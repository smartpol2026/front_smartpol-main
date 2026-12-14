import { API_URL, getAuthHeaders, getToken, apiCall } from "./config";

export async function assignWitnessTable(payload) {
  return apiCall(
    `${API_URL}/election-day/witness-assignments`,
    {
      method: "POST",
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    },
    "asignar mesa al testigo",
  );
}

export async function updateWitnessAssignment(payload) {
  return apiCall(
    `${API_URL}/election-day/witness-assignments`,
    {
      method: "PATCH",
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    },
    "actualizar mesa del testigo",
  );
}

export async function getMyTable() {
  return apiCall(
    `${API_URL}/election-day/my-table`,
    { headers: getAuthHeaders() },
    "obtener mi mesa",
  );
}

export async function createMyTableReport(payload, evidenceFile) {
  if (evidenceFile) {
    const formData = new FormData();
    Object.entries(payload || {}).forEach(([key, value]) => {
      if (value === undefined || value === null) return;
      // Booleanos y 0 deben enviarse (isE14, estimatedParticipation).
      if (typeof value === "boolean" || typeof value === "number") {
        formData.append(key, String(value));
        return;
      }
      if (value !== "") {
        formData.append(key, String(value));
      }
    });
    formData.append("evidence", evidenceFile);

    const token = getToken();
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;

    return apiCall(
      `${API_URL}/election-day/my-table/reports`,
      {
        method: "POST",
        headers,
        body: formData,
      },
      "enviar reporte de mesa",
    );
  }

  return apiCall(
    `${API_URL}/election-day/my-table/reports`,
    {
      method: "POST",
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    },
    "enviar reporte de mesa",
  );
}

export async function createMyTableNovelty(payload) {
  return apiCall(
    `${API_URL}/election-day/my-table/novelties`,
    {
      method: "POST",
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    },
    "crear novedad de mesa",
  );
}

export async function getControlBoard(campaignId) {
  const params = new URLSearchParams();
  if (campaignId) params.append("campaignId", String(campaignId));
  const query = params.toString() ? `?${params.toString()}` : "";

  return apiCall(
    `${API_URL}/election-day/control-board${query}`,
    { headers: getAuthHeaders() },
    "obtener tablero de control",
  );
}

export async function getCampaignNovelties(campaignId) {
  const params = new URLSearchParams();
  if (campaignId) params.append("campaignId", String(campaignId));
  const query = params.toString() ? `?${params.toString()}` : "";

  return apiCall(
    `${API_URL}/election-day/novelties${query}`,
    { headers: getAuthHeaders() },
    "obtener novedades de campaña",
  );
}

export async function getControlBoardMapPoints({
  departmentCode,
  municipalityCode,
} = {}) {
  const params = new URLSearchParams();
  if (departmentCode) params.append("departmentCode", String(departmentCode));
  if (municipalityCode) {
    params.append("municipalityCode", String(municipalityCode));
  }
  const query = params.toString() ? `?${params.toString()}` : "";

  return apiCall(
    `${API_URL}/control-board/map-points${query}`,
    { headers: getAuthHeaders() },
    "obtener puntos del mapa",
  );
}

/**
 * Listado paginado de reportes por campaña.
 * Filtros: votingBoothId, tableNumber, userId, isE14
 * Respuesta: data, page, limit, total, pages, hasNextPage, hasPreviousPage
 */
export async function getCampaignReports(
  campaignId,
  {
    page = 1,
    limit = 20,
    votingBoothId,
    tableNumber,
    userId,
    isE14,
  } = {},
) {
  if (!campaignId) {
    throw new Error("campaignId es requerido");
  }

  const params = new URLSearchParams();
  params.append("page", String(page));
  params.append("limit", String(Math.min(Number(limit) || 20, 100)));
  if (votingBoothId) params.append("votingBoothId", String(votingBoothId));
  if (tableNumber !== undefined && tableNumber !== null && tableNumber !== "") {
    params.append("tableNumber", String(tableNumber));
  }
  if (userId) params.append("userId", String(userId));
  if (typeof isE14 === "boolean") params.append("isE14", String(isE14));

  return apiCall(
    `${API_URL}/election-day/campaigns/${campaignId}/reports?${params.toString()}`,
    { headers: getAuthHeaders() },
    "obtener reportes de campaña",
  );
}

export async function getElectionResultCampaigns() {
  return apiCall(
    `${API_URL}/election-day/results/campaigns`,
    { headers: getAuthHeaders() },
    "obtener campañas habilitadas para resultados",
  );
}

export async function getElectionResults(campaignId, { page = 1, limit = 20 } = {}) {
  const params = new URLSearchParams({ campaignId, page, limit });
  return apiCall(
    `${API_URL}/election-day/results?${params}`,
    { headers: getAuthHeaders() },
    "obtener resultados electorales",
  );
}

export async function createElectionResult({
  campaignId, candidateId, votingBoothId, tableNumber, votes, evidence,
}) {
  const body = new FormData();
  for (const [key, value] of Object.entries({
    campaignId, candidateId, votingBoothId, tableNumber, votes,
  })) {
    body.append(key, String(value));
  }
  body.append("evidence", evidence);

  const token = getToken();
  return apiCall(
    `${API_URL}/election-day/results`,
    {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body,
    },
    "guardar resultado electoral",
  );
}

/** Detalle de un reporte (evidencia, campaña, puesto, usuario creador). */
export async function getElectionDayReportById(reportId) {
  if (!reportId) {
    throw new Error("reportId es requerido");
  }

  return apiCall(
    `${API_URL}/election-day/reports/${reportId}`,
    { headers: getAuthHeaders() },
    "obtener detalle del reporte",
  );
}

/** URL absoluta de evidencia de un reporte (ruta relativa o absoluta). */
export function resolveElectionDayEvidenceUrl(evidencePath) {
  if (!evidencePath || typeof evidencePath !== "string") return null;
  const trimmed = evidencePath.trim();
  if (!trimmed) return null;
  if (/^(https?:|blob:|data:)/i.test(trimmed)) return trimmed;

  const base = String(API_URL || "").replace(/\/$/, "");
  if (trimmed.startsWith("/")) return `${base}${trimmed}`;
  return `${base}/${trimmed}`;
}
