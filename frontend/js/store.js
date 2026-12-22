/*
 * Mnjenje – sloj za podatke.
 * Isti interfejs za tri okruženja:
 *  - RestStore:     sopstveni server (FastAPI + SQLite) – produkcija, javni upitnici
 *  - ClaudeDbStore: baza artefakta u Claude-u – radna verzija
 *  - LocalStore:    localStorage – rad bez servera (npr. otvaranje fajla lokalno)
 * Demo istraživanja (study.demo === true) dobijaju sintetičke odgovore generisane u letu.
 */
(function (root) {
  "use strict";

  function withDemo(study, stored) {
    if (!study || !study.demo) return stored;
    return Model.demoResponses(study, study.demoN || 650, study.demoSeed || 4242).concat(stored);
  }

  // ---------------- REST (sopstveni server) ----------------
  class RestStore {
    constructor(base) { this.base = base || ""; this.kind = "server"; this.label = "Server baza (SQLite)"; this.canPublicSurvey = true; this.canShare = true; }
    token() { try { return localStorage.getItem("mnjenje_token") || ""; } catch (e) { return ""; } }
    setToken(t) { try { localStorage.setItem("mnjenje_token", t); } catch (e) {} }
    async req(method, path, body, auth) {
      const h = { "Content-Type": "application/json" }; if (auth !== false) h["X-Admin-Token"] = this.token();
      const r = await fetch(this.base + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
      if (r.status === 401) { const e = new Error("Potrebna je prijava."); e.code = 401; throw e; }
      if (!r.ok) { let msg = r.statusText; try { msg = (await r.json()).detail || msg; } catch (e) {} throw new Error(msg); }
      return r.status === 204 ? null : r.json();
    }
    async login(password) { const r = await this.req("POST", "/api/login", { password }, false); this.setToken(r.token); return true; }
    async checkAuth() { const r = await this.req("GET", "/api/session"); return !!r.authed; }
    logout() { this.setToken(""); }
    listStudies() { return this.req("GET", "/api/studies"); }
    getStudy(id) { return this.req("GET", "/api/studies/" + encodeURIComponent(id)); }
    saveStudy(s) { return this.req("PUT", "/api/studies/" + encodeURIComponent(s.id), s); }
    deleteStudy(id) { return this.req("DELETE", "/api/studies/" + encodeURIComponent(id)); }
    async listResponses(study) { const stored = await this.req("GET", "/api/studies/" + encodeURIComponent(study.id) + "/responses"); return withDemo(study, stored); }
    deleteResponse(studyId, rid) { return this.req("DELETE", "/api/studies/" + encodeURIComponent(studyId) + "/responses/" + encodeURIComponent(rid)); }
    importResponses(studyId, list) { return this.req("POST", "/api/studies/" + encodeURIComponent(studyId) + "/responses/bulk", { responses: list }); }
    getPublicStudy(id) { return this.req("GET", "/api/public/studies/" + encodeURIComponent(id), null, false); }
    submitResponse(studyId, r) { return this.req("POST", "/api/public/studies/" + encodeURIComponent(studyId) + "/responses", r, false); }
    surveyUrl(id) { return location.origin + "/s/" + encodeURIComponent(id); }
    // link za klijenta (samo pregled)
    createShare(id) { return this.req("POST", "/api/studies/" + encodeURIComponent(id) + "/share"); }
    revokeShare(id) { return this.req("DELETE", "/api/studies/" + encodeURIComponent(id) + "/share"); }
    async getClientView(token) { const v = await this.req("GET", "/api/client/" + encodeURIComponent(token), null, false); v.responses = withDemo(v.study, v.responses); return v; }
    clientUrl(token) { return location.origin + "/k/" + encodeURIComponent(token); }
  }

  // ---------------- baza artefakta u Claude-u ----------------
  class ClaudeDbStore {
    constructor(db) { this.db = db; this.kind = "claude"; this.label = "Baza u Claude-u"; this.canPublicSurvey = false; }
    async checkAuth() { return true; }
    async listStudies() { const s = await this.db.collection("studies").get(); return s.docs.map(d => d.data()).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))); }
    async getStudy(id) { const s = await this.db.doc("studies/" + id).get(); return s.exists ? JSON.parse(JSON.stringify(s.data())) : null; }
    async saveStudy(st) { await this.db.doc("studies/" + st.id).set(JSON.parse(JSON.stringify(st))); return st; }
    async deleteStudy(id) {
      const q = await this.db.collection("responses").where("studyId", "==", id).get();
      for (const d of q.docs) await this.db.doc("responses/" + d.id).delete();
      await this.db.doc("studies/" + id).delete();
    }
    async listResponses(study) { const q = await this.db.collection("responses").where("studyId", "==", study.id).get(); return withDemo(study, q.docs.map(d => d.data())); }
    async deleteResponse(studyId, rid) { await this.db.doc("responses/" + rid).delete(); }
    async importResponses(studyId, list, onProgress) {
      let n = 0;
      for (const r of list) { r.studyId = studyId; r.id = r.id || Model.uid("r-"); await this.db.doc("responses/" + r.id).set(r); n++; if (onProgress) onProgress(n, list.length); }
      return { inserted: n };
    }
    getPublicStudy(id) { return this.getStudy(id); }
    async submitResponse(studyId, r) { r.id = Model.uid("r-"); r.studyId = studyId; r.createdAt = new Date().toISOString(); await this.db.doc("responses/" + r.id).set(r); return { id: r.id }; }
    surveyUrl(id) { return "#/s/" + id; }
  }

  // ---------------- localStorage ----------------
  class LocalStore {
    constructor() { this.kind = "local"; this.label = "Lokalno (ovaj pregledač)"; this.canPublicSurvey = false; this.mem = {}; }
    _get(k, d) { try { const v = localStorage.getItem("mnjenje_" + k); return v ? JSON.parse(v) : d; } catch (e) { return this.mem[k] !== undefined ? this.mem[k] : d; } }
    _set(k, v) { try { localStorage.setItem("mnjenje_" + k, JSON.stringify(v)); } catch (e) { this.mem[k] = v; } }
    async checkAuth() { return true; }
    async listStudies() { return this._get("studies", []); }
    async getStudy(id) { return this._get("studies", []).find(s => s.id === id) || null; }
    async saveStudy(st) { const all = this._get("studies", []).filter(s => s.id !== st.id); all.unshift(st); this._set("studies", all); return st; }
    async deleteStudy(id) { this._set("studies", this._get("studies", []).filter(s => s.id !== id)); this._set("resp_" + id, []); }
    async listResponses(study) { return withDemo(study, this._get("resp_" + study.id, [])); }
    async deleteResponse(studyId, rid) { this._set("resp_" + studyId, this._get("resp_" + studyId, []).filter(r => r.id !== rid)); }
    async importResponses(studyId, list) { const all = this._get("resp_" + studyId, []); list.forEach(r => { r.studyId = studyId; r.id = r.id || Model.uid("r-"); all.push(r); }); this._set("resp_" + studyId, all); return { inserted: list.length }; }
    getPublicStudy(id) { return this.getStudy(id); }
    async submitResponse(studyId, r) { r.id = Model.uid("r-"); r.createdAt = new Date().toISOString(); await this.importResponses(studyId, [r]); return { id: r.id }; }
    surveyUrl(id) { return "#/s/" + id; }
  }

  async function detectStore() {
    if (root.claude && typeof root.claude.use === "function") {
      const db = await Promise.race([root.claude.use("db"), new Promise(r => setTimeout(() => r(null), 12000))]);
      return db ? new ClaudeDbStore(db) : new LocalStore();
    }
    if (location.protocol.startsWith("http")) {
      try { const r = await fetch("/api/health"); if (r.ok) { const j = await r.json(); if (j.app === "mnjenje") return new RestStore(""); } } catch (e) {}
    }
    return new LocalStore();
  }

  root.MnjenjeStore = { RestStore, ClaudeDbStore, LocalStore, detectStore };
})(window);
