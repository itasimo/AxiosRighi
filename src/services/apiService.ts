// Import the compiled API wrapper directly as specified in the directive
const { AxiosAPI } = require("../../api/index.js");

let apiInstance: any = null;
let webSessionInitialized = false;
let cachedIdAlunno: string | null = null;

async function ensureWebSession(api: any, forceRefresh = false) {
  const session = api?.web?.getSessionProps;
  const healthy = !!(
    session &&
    session.sessionID &&
    session.axToken &&
    session.redirectUrl
  );
  if (!webSessionInitialized || !healthy || forceRefresh) {
    try {
      await api.web.toWEBSession(api.codiceFiscale, api.usersession);
      webSessionInitialized = true;
    } catch (e) {
      console.warn('Error initializing web session:', e);
      webSessionInitialized = false;
      throw e;
    }
  }
}

export const ApiService = {
  getInstance() {
    if (!apiInstance) {
      apiInstance = new AxiosAPI();
    }
    return apiInstance;
  },

  async login(codiceFiscale: string, codiceUtente: string, password: string) {
    const api = this.getInstance();
    const response = await api.login(codiceFiscale, codiceUtente, password);
    if (response && response.studente && response.studente.QRCode) {
      const qrData = JSON.parse(response.studente.QRCode);
      apiInstance.qrCode = qrData.qr;
    }
    webSessionInitialized = false;
    return response;
  },

  getQRCode() {
    return apiInstance ? `{"qr":"${apiInstance.qrCode}"}` : null;
  },

  isLoggedIn(): boolean {
    return !!(apiInstance && apiInstance.isLoggedIn);
  },

  getStudentInfo() {
    return apiInstance ? apiInstance.studentInfo : null;
  },

  async getCompiti() {
    const api = this.getInstance();
    const data = await api.get("compiti");
    return Array.isArray(data) ? data : [];
  },

  async getVerifiche() {
    const api = this.getInstance();
    const data = await api.get("verifiche");
    return Array.isArray(data) ? data : [];
  },

  async getVoti() {
    const api = this.getInstance();
    const data = await api.get("voti");
    return Array.isArray(data) ? data : [];
  },

  async getNote() {
    const api = this.getInstance();
    const raw = await api.get("note");
    const allNotes: any[] = [];
    if (Array.isArray(raw)) {
      for (const q of raw) {
        if (q.note && Array.isArray(q.note)) {
          allNotes.push(
            ...q.note.map((n: any) => ({ ...n, quadrimestre: q.quadrimestre })),
          );
        } else if (q.nota) {
          allNotes.push(q);
        }
      }
    }
    return allNotes.filter(
      (n) =>
        (n.tipoNota || "").toLowerCase().includes("disciplinar") ||
        n.tipo === "Disciplinare" ||
        (n.tipoNota && !n.tipoNota.toLowerCase().includes("annotazione")),
    );
  },

  async getAnnotazioni() {
    const api = this.getInstance();
    const raw = await api.get("note");
    const allNotes: any[] = [];
    if (Array.isArray(raw)) {
      for (const q of raw) {
        if (q.note && Array.isArray(q.note)) {
          allNotes.push(
            ...q.note.map((n: any) => ({ ...n, quadrimestre: q.quadrimestre })),
          );
        } else if (q.nota) {
          allNotes.push(q);
        }
      }
    }
    return allNotes.filter(
      (n) =>
        (n.tipoNota || "").toLowerCase().includes("annotazione") ||
        (n.tipo || "").toLowerCase().includes("annotazione"),
    );
  },

  async getComunicazioniMobile() {
    const api = this.getInstance();
    const data = await api.get("comunicazioni");
    const list = Array.isArray(data) ? data : [];
    const withAlunno = list.find((item: any) => item?.idAlunno);
    if (withAlunno) cachedIdAlunno = String(withAlunno.idAlunno);
    return list;
  },

  async markComunicazioneLetta(item: any): Promise<void> {
    const api = this.getInstance();
    const id = item?.intId ?? item?.id;
    const idAlunno = item?.idAlunno ?? cachedIdAlunno;
    if (id == null || id === "" || !idAlunno) {
      throw new Error("Missing ids to confirm comunicazione as read");
    }
    await api.segnaComunicazioneLetta({ id, idAlunno });
  },

  async getComunicazioniWebArchive() {
    const api = this.getInstance();
    try {
      await ensureWebSession(api);
      const data = await api.web.get("comunicazioni");
      return Array.isArray(data) ? data : [];
    } catch (e) {
      await ensureWebSession(api, true);
      const data = await api.web.get("comunicazioni");
      return Array.isArray(data) ? data : [];
    }
  },

  async getDocumenti() {
    const api = this.getInstance();
    try {
      await ensureWebSession(api);
      const data = await api.web.get("documenti");
      return Array.isArray(data) ? data : [];
    } catch (e) {
      await ensureWebSession(api, true);
      const data = await api.web.get("documenti");
      return Array.isArray(data) ? data : [];
    }
  },

  async getPagoscuola() {
    const api = this.getInstance();
    try {
      await ensureWebSession(api);
      return await api.web.get("pagoscuola");
    } catch (e) {
      await ensureWebSession(api, true);
      return await api.web.get("pagoscuola");
    }
  },

  async getLibri() {
    const api = this.getInstance();
    try {
      await ensureWebSession(api);
      const data = await api.web.get("libri");
      return Array.isArray(data) ? data : [];
    } catch (e) {
      await ensureWebSession(api, true);
      const data = await api.web.get("libri");
      return Array.isArray(data) ? data : [];
    }
  },

  async getTimelineForDates(dates: Date[]): Promise<any[]> {
    const api = this.getInstance();
    const fetchOne = async (date: Date): Promise<any[]> => {
      const attempt = async () => {
        await ensureWebSession(api);
        const res = await api.web.getTimeline(date);
        return res && Array.isArray(res.eventi) ? res.eventi : [];
      };
      try {
        return await attempt();
      } catch (e) {
        try {
          await ensureWebSession(api, true);
          return await attempt();
        } catch (e2) {
          console.warn("Error loading timeline:", e2);
          return [];
        }
      }
    };
    const results = await Promise.all(dates.map(fetchOne));
    return results.flat();
  },

  async getOrario() {
    const api = this.getInstance();
    const data = await api.get("orario");
    return Array.isArray(data) ? data : [];
  },

  async getAssenze() {
    const api = this.getInstance();
    const data = await api.get("assenze");
    if (!Array.isArray(data)) return [];
    const flat: any[] = [];
    for (const q of data) {
      if (Array.isArray(q?.assenze)) {
        for (const a of q.assenze) {
          flat.push({ ...a, quadrimestre: q.quadrimestre });
        }
      } else if (q?.data) {
        flat.push(q);
      }
    }
    return flat;
  },

  async getPermessi() {
    const api = this.getInstance();
    const data = await api.get("permessi");
    const empty = {
      richiesteDaAutorizzare: [],
      richiesteNonAutorizzate: [],
      permessiDaAutorizzare: [],
      permessiAutorizzati: [],
    };
    if (!data || typeof data !== "object") return empty;
    return {
      richiesteDaAutorizzare: Array.isArray(data.richiesteDaAutorizzare)
        ? data.richiesteDaAutorizzare
        : [],
      richiesteNonAutorizzate: Array.isArray(data.richiesteNonAutorizzate)
        ? data.richiesteNonAutorizzate
        : [],
      permessiDaAutorizzare: Array.isArray(data.permessiDaAutorizzare)
        ? data.permessiDaAutorizzare
        : [],
      permessiAutorizzati: Array.isArray(data.permessiAutorizzati)
        ? data.permessiAutorizzati
        : [],
    };
  },

  async inserisciPermesso(request: {
    tipo: "E" | "U" | "A";
    data: string;
    orario?: string;
    ora?: string;
    motivo?: string;
  }) {
    const api = this.getInstance();
    return await api.inserisciPermesso(request);
  },
};
