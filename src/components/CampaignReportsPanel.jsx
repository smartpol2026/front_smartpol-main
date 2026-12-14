import { useCallback, useEffect, useMemo, useState } from "react";
import {
  getCampaignReports,
  getElectionDayReportById,
} from "../api/election-day";
import { API_URL, getToken } from "../api/config";
import { getCampaignWitnesses } from "../api/users";
import { getVotingBooths } from "../api/votingbooths";
import Pagination from "./Pagination";
import { EyeIcon, XMarkIcon } from "@heroicons/react/24/outline";

const REPORT_STATUS_LABELS = {
  apertura: "Apertura",
  en_operacion: "En operación",
  operativo: "Operativo",
  cierre: "Cierre",
  sin_novedad: "Sin novedad",
  sin_reporte: "Sin reporte",
};

const reportStatusClass = {
  apertura: "bg-sky-100 text-sky-700",
  en_operacion: "bg-amber-100 text-amber-700",
  operativo: "bg-emerald-100 text-emerald-700",
  sin_novedad: "bg-teal-100 text-teal-700",
  cierre: "bg-violet-100 text-violet-700",
  sin_reporte: "bg-gray-100 text-gray-700",
};

function formatStatus(status) {
  return (
    REPORT_STATUS_LABELS[status] ||
    String(status || "-")
      .replace(/_/g, " ")
      .replace(/\b\w/g, (char) => char.toUpperCase())
  );
}

function formatPeopleCount(value) {
  if (value == null || value === "") return "-";
  const num = Number(value);
  if (!Number.isFinite(num)) return "-";
  return `${Math.round(num)} personas`;
}

function formatDateTime(value) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("es-CO", {
    dateStyle: "short",
    timeStyle: "short",
    hourCycle: "h23",
  }).format(date);
}

function pickEmail(...candidates) {
  for (const value of candidates) {
    if (typeof value === "string" && value.includes("@")) return value;
    if (value && typeof value === "object") {
      if (typeof value.email === "string" && value.email.includes("@")) {
        return value.email;
      }
    }
  }
  return null;
}

function reportUserId(report) {
  if (!report || typeof report !== "object") return null;
  return (
    report.createdByUser?.id ??
    report.userId ??
    report.user_id ??
    report.createdById ??
    report.created_by_id ??
    report.user?.id ??
    report.createdBy?.id ??
    report.creator?.id ??
    report.witness?.id ??
    null
  );
}

function reportUserEmail(report, usersById = {}) {
  if (!report) return "-";

  const nestedEmail = pickEmail(
    report.createdByUser,
    report.user,
    report.createdBy,
    report.creator,
    report.witness,
    report.reportedBy,
    report.userEmail,
    report.witnessEmail,
    report.reporterEmail,
    report.email,
  );
  if (nestedEmail) return nestedEmail;

  const id = reportUserId(report);
  if (id != null) {
    const mapped = usersById[String(id)] || usersById[Number(id)];
    const mappedEmail = pickEmail(mapped, mapped?.email);
    if (mappedEmail) return mappedEmail;
  }

  return "-";
}

function unwrapReport(payload) {
  if (!payload || typeof payload !== "object") return payload;

  const siblingUser =
    payload.createdByUser ||
    payload.user ||
    payload.createdBy ||
    null;

  if (payload.data && typeof payload.data === "object" && !Array.isArray(payload.data)) {
    return {
      ...payload.data,
      createdByUser:
        payload.data.createdByUser || payload.data.user || siblingUser,
    };
  }
  if (payload.report && typeof payload.report === "object") {
    return {
      ...payload.report,
      createdByUser:
        payload.report.createdByUser || payload.report.user || siblingUser,
    };
  }
  return payload;
}

function extractEvidenceRaw(report) {
  if (!report) return null;
  const candidates = [
    report.evidenceUrl,
    report.evidence_url,
    report.evidence?.url,
    report.evidence?.path,
    report.evidence?.key,
    report.evidence?.filename,
    report.evidence?.fileName,
    report.fileUrl,
    report.file_url,
    report.mediaUrl,
    typeof report.evidence === "string" ? report.evidence : null,
  ];
  return candidates.find((value) => typeof value === "string" && value.trim()) || null;
}

function resolveMediaUrl(value) {
  if (!value || typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^(https?:|blob:|data:)/i.test(trimmed)) return trimmed;

  const base = String(API_URL || "").replace(/\/$/, "");
  if (!base) return trimmed;
  if (trimmed.startsWith("/")) return `${base}${trimmed}`;
  return `${base}/${trimmed}`;
}

function detectEvidenceKind(url, mimeType = "") {
  const mime = String(mimeType || "").toLowerCase();
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";

  if (typeof url === "string") {
    if (/\.(png|jpe?g|gif|webp|bmp|svg)(\?|$)/i.test(url)) return "image";
    if (/\.(mp4|webm|ogg|mov|m4v)(\?|$)/i.test(url)) return "video";
  }
  return "file";
}

function userBelongsToCampaign(user, campaignId) {
  if (!campaignId || !user) return false;
  const id = Number(campaignId);
  if (Array.isArray(user.campaignIds)) {
    return user.campaignIds.some((value) => Number(value) === id);
  }
  if (Array.isArray(user.campaigns)) {
    return user.campaigns.some(
      (campaign) => Number(campaign?.id ?? campaign) === id,
    );
  }
  return true;
}

const PREVIEW_LIMIT = 4;
const PAGE_SIZE = 10;

function emptyPage(limit = PAGE_SIZE) {
  return {
    data: [],
    page: 1,
    limit,
    total: 0,
    pages: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  };
}

function ReportDetailModal({
  reportId,
  onClose,
  showReporter = true,
  usersById = {},
}) {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [evidenceSrc, setEvidenceSrc] = useState(null);
  const [evidenceKind, setEvidenceKind] = useState("file");
  const [evidenceError, setEvidenceError] = useState("");
  const [evidenceLoading, setEvidenceLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const detail = unwrapReport(await getElectionDayReportById(reportId));
        if (!cancelled) setReport(detail);
      } catch (err) {
        if (!cancelled) {
          setError(
            err.response?.data?.message ||
              err.message ||
              "No se pudo cargar el detalle del reporte",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    if (reportId) load();
    return () => {
      cancelled = true;
    };
  }, [reportId]);

  useEffect(() => {
    let cancelled = false;
    let objectUrl = null;

    const loadEvidence = async () => {
      setEvidenceSrc(null);
      setEvidenceError("");
      setEvidenceKind("file");

      const raw = extractEvidenceRaw(report);
      const absoluteUrl = resolveMediaUrl(raw);
      if (!absoluteUrl) return;

      const mimeHint =
        report?.evidence?.mimeType ||
        report?.evidence?.contentType ||
        report?.evidenceMimeType ||
        "";
      setEvidenceKind(detectEvidenceKind(absoluteUrl, mimeHint));
      setEvidenceLoading(true);

      try {
        const token = getToken();
        const response = await fetch(absoluteUrl, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });

        if (!response.ok) {
          throw new Error(`No se pudo abrir la evidencia (${response.status})`);
        }

        const blob = await response.blob();
        if (cancelled) return;

        objectUrl = URL.createObjectURL(blob);
        setEvidenceSrc(objectUrl);
        setEvidenceKind(
          detectEvidenceKind(absoluteUrl, blob.type || mimeHint),
        );
      } catch (err) {
        // Fallback: URL pública directa (sin auth)
        if (!cancelled) {
          setEvidenceSrc(absoluteUrl);
          setEvidenceError(
            err.message ||
              "No se pudo autenticar la evidencia; se intentará abrir directo",
          );
        }
      } finally {
        if (!cancelled) setEvidenceLoading(false);
      }
    };

    if (report) loadEvidence();

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [report]);

  const booth =
    report?.votingBooth || report?.booth || report?.voting_booth || null;
  const campaign = report?.campaign || null;
  const hasEvidence = Boolean(extractEvidenceRaw(report));

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <button
        type="button"
        className="absolute inset-0 bg-black/40"
        aria-label="Cerrar detalle"
        onClick={onClose}
      />
      <div className="relative z-10 flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
          <h3 className="text-lg font-semibold text-gray-900">
            Detalle del reporte
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100"
            aria-label="Cerrar"
          >
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-5 space-y-4">
          {loading && (
            <p className="text-sm text-gray-500">Cargando detalle...</p>
          )}
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {error}
            </div>
          )}
          {!loading && !error && report && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                    reportStatusClass[report.status] ||
                    "bg-gray-100 text-gray-700"
                  }`}
                >
                  {formatStatus(report.status)}
                </span>
                <span className="text-sm text-gray-500">
                  {formatDateTime(report.createdAt || report.created_at)}
                </span>
              </div>

              <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-sm">
                <div>
                  <dt className="text-gray-500">Campaña</dt>
                  <dd className="font-medium text-gray-900">
                    {campaign?.name || report.campaignName || "-"}
                  </dd>
                </div>
                <div>
                  <dt className="text-gray-500">Mesa</dt>
                  <dd className="font-medium text-gray-900">
                    {report.tableNumber ?? "-"}
                  </dd>
                </div>
                <div>
                  <dt className="text-gray-500">Puesto</dt>
                  <dd className="font-medium text-gray-900">
                    {booth?.name ||
                      report.votingBoothName ||
                      report.boothName ||
                      "-"}
                  </dd>
                </div>
                <div>
                  <dt className="text-gray-500">Municipio</dt>
                  <dd className="font-medium text-gray-900">
                    {booth?.municipality?.name ||
                      booth?.municipalityName ||
                      report.municipalityName ||
                      "-"}
                  </dd>
                </div>
                <div>
                  <dt className="text-gray-500">Participación evidenciada</dt>
                  <dd className="font-medium text-gray-900">
                    {formatPeopleCount(report.estimatedParticipation)}
                  </dd>
                </div>
                <div>
                  <dt className="text-gray-500">Formato E-14</dt>
                  <dd className="font-medium text-gray-900">
                    {report.isE14 ? "Sí" : "No"}
                  </dd>
                </div>
                {showReporter && (
                  <div>
                    <dt className="text-gray-500">Reportado por</dt>
                    <dd className="font-medium text-gray-900">
                      {reportUserEmail(report, usersById)}
                    </dd>
                  </div>
                )}
              </dl>

              {report.observations && (
                <div>
                  <p className="text-sm text-gray-500 mb-1">Observaciones</p>
                  <p className="rounded-xl border border-gray-100 bg-gray-50 p-3 text-sm text-gray-800">
                    {report.observations}
                  </p>
                </div>
              )}

              {hasEvidence && (
                <div>
                  <p className="mb-2 text-sm text-gray-500">Evidencia</p>
                  {evidenceLoading && (
                    <p className="text-sm text-gray-500">Cargando evidencia...</p>
                  )}
                  {!evidenceLoading && evidenceSrc && evidenceKind === "image" && (
                    <img
                      src={evidenceSrc}
                      alt="Evidencia del reporte"
                      className="max-h-72 w-full rounded-xl border border-gray-100 bg-gray-50 object-contain"
                    />
                  )}
                  {!evidenceLoading && evidenceSrc && evidenceKind === "video" && (
                    <video
                      src={evidenceSrc}
                      controls
                      className="max-h-72 w-full rounded-xl border border-gray-100 bg-black"
                    />
                  )}
                  {!evidenceLoading && evidenceSrc && (
                    <div className="mt-2">
                      <a
                        href={evidenceSrc}
                        target="_blank"
                        rel="noreferrer"
                        className="text-sm font-medium text-brand-600 hover:underline"
                      >
                        Abrir evidencia
                      </a>
                      {evidenceError && (
                        <p className="mt-1 text-xs text-amber-700">
                          {evidenceError}
                        </p>
                      )}
                    </div>
                  )}
                  {!evidenceLoading && !evidenceSrc && (
                    <p className="text-sm text-red-600">
                      No se pudo cargar la evidencia
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Listado paginado de reportes de campaña.
 * @param {number|string} campaignId
 * @param {boolean} showFilters — puesto/mesa/usuario (director)
 * @param {boolean} showUserColumn — columna Usuario (ocultar para testigo)
 * @param {number} [limit]
 * @param {string} [title]
 * @param {boolean} [embedded] — sin card externa (p.ej. dentro de un modal)
 */
export default function CampaignReportsPanel({
  campaignId,
  showFilters = true,
  showUserColumn = true,
  limit = PAGE_SIZE,
  title = "Reportes de campaña",
  embedded = false,
}) {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(emptyPage);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [booths, setBooths] = useState([]);
  const [witnesses, setWitnesses] = useState([]);
  const [selectedReportId, setSelectedReportId] = useState(null);

  const [filters, setFilters] = useState({
    votingBoothId: "",
    tableNumber: "",
    userId: "",
  });
  const [appliedFilters, setAppliedFilters] = useState({
    votingBoothId: "",
    tableNumber: "",
    userId: "",
  });

  const loadReports = useCallback(async () => {
    if (!campaignId) {
      setResult(emptyPage());
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");
    try {
      const response = await getCampaignReports(campaignId, {
        page,
        limit,
        votingBoothId: appliedFilters.votingBoothId || undefined,
        tableNumber: appliedFilters.tableNumber || undefined,
        userId: appliedFilters.userId || undefined,
      });

      const rows = Array.isArray(response?.data)
        ? response.data
        : Array.isArray(response)
          ? response
          : [];

      setResult({
        data: rows,
        page: Number(response?.page) || page,
        limit: Number(response?.limit) || limit,
        total: Number(response?.total) || rows.length,
        pages: Number(response?.pages) || 1,
        hasNextPage: Boolean(response?.hasNextPage),
        hasPreviousPage: Boolean(response?.hasPreviousPage),
      });
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.message ||
          "No se pudieron cargar los reportes",
      );
      setResult(emptyPage());
    } finally {
      setLoading(false);
    }
  }, [campaignId, page, limit, appliedFilters]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  useEffect(() => {
    if (!showFilters) return undefined;
    let cancelled = false;

    getVotingBooths()
      .then((response) => {
        if (cancelled) return;
        const list = Array.isArray(response)
          ? response
          : Array.isArray(response?.data)
            ? response.data
            : [];
        setBooths(list);
      })
      .catch(() => {
        if (!cancelled) setBooths([]);
      });

    return () => {
      cancelled = true;
    };
  }, [showFilters]);

  useEffect(() => {
    // Cargar testigos para el filtro y para resolver email por userId.
    if (!campaignId || (!showFilters && !showUserColumn)) {
      setWitnesses([]);
      return undefined;
    }

    let cancelled = false;

    getCampaignWitnesses(campaignId, { page: 1, limit: 100 })
      .then((response) => {
        if (cancelled) return;
        const list = Array.isArray(response?.data)
          ? response.data
          : Array.isArray(response)
            ? response
            : [];
        const scoped = list.filter((item) =>
          userBelongsToCampaign(item, campaignId),
        );
        setWitnesses(scoped.length > 0 ? scoped : list);
      })
      .catch(() => {
        if (!cancelled) setWitnesses([]);
      });

    return () => {
      cancelled = true;
    };
  }, [showFilters, showUserColumn, campaignId]);

  const usersById = useMemo(() => {
    const map = {};
    witnesses.forEach((witness) => {
      if (witness?.id == null) return;
      map[String(witness.id)] = witness;
      map[Number(witness.id)] = witness;
    });
    // También indexar usuarios embebidos en reportes de la página actual.
    (result.data || []).forEach((report) => {
      const embedded =
        report?.createdByUser ||
        report?.user ||
        report?.createdBy ||
        report?.witness;
      const id = embedded?.id ?? reportUserId(report);
      if (id == null) return;
      if (embedded?.email) {
        map[String(id)] = embedded;
        map[Number(id)] = embedded;
      }
    });
    return map;
  }, [witnesses, result.data]);

  const tableOptions = useMemo(() => {
    const booth = booths.find(
      (item) => String(item.id) === String(filters.votingBoothId),
    );
    if (!booth) return [];

    const tablesCount = Number(
      booth.mesas ||
        booth.tablesCount ||
        booth.numberOfTables ||
        (Array.isArray(booth.tables) ? booth.tables.length : 0) ||
        0,
    );
    if (!tablesCount) return [];
    return Array.from({ length: tablesCount }, (_, index) => index + 1);
  }, [booths, filters.votingBoothId]);

  const columnCount = showUserColumn ? 7 : 6;

  const applyFilters = (event) => {
    event.preventDefault();
    setPage(1);
    setAppliedFilters({ ...filters });
  };

  const clearFilters = () => {
    const empty = { votingBoothId: "", tableNumber: "", userId: "" };
    setFilters(empty);
    setAppliedFilters(empty);
    setPage(1);
  };

  const content = (
    <>
      {showFilters && (
        <form
          onSubmit={applyFilters}
          className="grid grid-cols-1 gap-3 border-b border-gray-100 bg-gray-50 px-4 py-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end"
        >
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500">
              Puesto
            </label>
            <select
              value={filters.votingBoothId}
              onChange={(event) =>
                setFilters((prev) => ({
                  ...prev,
                  votingBoothId: event.target.value,
                  tableNumber: "",
                }))
              }
              className="app-input bg-white"
            >
              <option value="">Todos</option>
              {booths.map((booth) => (
                <option key={booth.id} value={booth.id}>
                  {booth.name}
                  {booth.mesas ? ` (${booth.mesas} mesas)` : ""}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500">
              Mesa
            </label>
            <select
              value={filters.tableNumber}
              onChange={(event) =>
                setFilters((prev) => ({
                  ...prev,
                  tableNumber: event.target.value,
                }))
              }
              className="app-input bg-white"
              disabled={!filters.votingBoothId || tableOptions.length === 0}
            >
              <option value="">
                {!filters.votingBoothId
                  ? "Selecciona un puesto"
                  : tableOptions.length === 0
                    ? "Sin mesas"
                    : "Todas"}
              </option>
              {tableOptions.map((table) => (
                <option key={table} value={table}>
                  Mesa {table}
                </option>
              ))}
            </select>
          </div>

          {showUserColumn && (
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500">
                Usuario
              </label>
              <select
                value={filters.userId}
                onChange={(event) =>
                  setFilters((prev) => ({
                    ...prev,
                    userId: event.target.value,
                  }))
                }
                className="app-input bg-white"
              >
                <option value="">Todos</option>
                {witnesses.map((witness) => (
                  <option key={witness.id} value={witness.id}>
                    {witness.email}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex gap-2">
            <button type="submit" className="app-btn-primary flex-1">
              Filtrar
            </button>
            <button
              type="button"
              onClick={clearFilters}
              className="app-btn-ghost flex-1"
            >
              Limpiar
            </button>
          </div>
        </form>
      )}

      {error && (
        <div className="mx-4 mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-gray-100 bg-[#F7F9FC]">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-bold uppercase text-gray-700">
                Fecha
              </th>
              <th className="px-4 py-3 text-left text-xs font-bold uppercase text-gray-700">
                Estado
              </th>
              <th className="px-4 py-3 text-left text-xs font-bold uppercase text-gray-700">
                Puesto
              </th>
              <th className="px-4 py-3 text-left text-xs font-bold uppercase text-gray-700">
                Mesa
              </th>
              <th className="px-4 py-3 text-left text-xs font-bold uppercase text-gray-700">
                Part. evidenciada
              </th>
              {showUserColumn && (
                <th className="px-4 py-3 text-left text-xs font-bold uppercase text-gray-700">
                  Usuario
                </th>
              )}
              <th className="px-4 py-3 text-right text-xs font-bold uppercase text-gray-700">
                Acciones
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading ? (
              <tr>
                <td
                  colSpan={columnCount}
                  className="px-4 py-8 text-center text-gray-500"
                >
                  Cargando reportes...
                </td>
              </tr>
            ) : result.data.length === 0 ? (
              <tr>
                <td
                  colSpan={columnCount}
                  className="px-4 py-8 text-center text-gray-500"
                >
                  Sin reportes
                </td>
              </tr>
            ) : (
              result.data.map((report) => (
                <tr key={report.id} className="hover:bg-gray-50">
                  <td className="whitespace-nowrap px-4 py-3">
                    {formatDateTime(report.createdAt || report.created_at)}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2 py-1 text-xs font-semibold ${
                        reportStatusClass[report.status] ||
                        "bg-gray-100 text-gray-700"
                      }`}
                    >
                      {formatStatus(report.status)}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {report.votingBoothName ||
                      report.boothName ||
                      report.votingBooth?.name ||
                      "-"}
                  </td>
                  <td className="px-4 py-3">
                    {report.tableNumber ?? "-"}
                  </td>
                  <td className="px-4 py-3">
                    {formatPeopleCount(report.estimatedParticipation)}
                  </td>
                  {showUserColumn && (
                    <td className="px-4 py-3">
                      {reportUserEmail(report, usersById)}
                    </td>
                  )}
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => setSelectedReportId(report.id)}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-medium text-brand-600 hover:bg-brand-50"
                    >
                      <EyeIcon className="h-4 w-4" />
                      Ver
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {result.total > 0 && (
        <Pagination
          currentPage={result.page}
          totalPages={Math.max(1, result.pages)}
          onPageChange={setPage}
          totalItems={result.total}
          itemsPerPage={result.limit}
        />
      )}

      {selectedReportId && (
        <ReportDetailModal
          reportId={selectedReportId}
          onClose={() => setSelectedReportId(null)}
          showReporter={showUserColumn}
          usersById={usersById}
        />
      )}
    </>
  );

  if (embedded) {
    return <div className="min-h-0 flex flex-col">{content}</div>;
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-card">
      <div className="border-b border-gray-100 px-6 py-4">
        <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
        <p className="mt-1 text-sm text-gray-500">
          Listado paginado de reportes de la jornada
        </p>
      </div>
      {content}
    </div>
  );
}

/** Tarjeta compacta: 4 últimos reportes + modal con tabla paginada (10). */
export function CampaignReportsPreviewCard({
  campaignId,
  title = "Últimos reportes",
}) {
  const [reports, setReports] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [selectedReportId, setSelectedReportId] = useState(null);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      if (!campaignId) {
        setReports([]);
        setTotal(0);
        setLoading(false);
        return;
      }

      setLoading(true);
      setError("");
      try {
        const response = await getCampaignReports(campaignId, {
          page: 1,
          limit: PREVIEW_LIMIT,
        });
        if (cancelled) return;

        const rows = Array.isArray(response?.data)
          ? response.data
          : Array.isArray(response)
            ? response
            : [];
        setReports(rows.slice(0, PREVIEW_LIMIT));
        setTotal(Number(response?.total) || rows.length);
      } catch (err) {
        if (!cancelled) {
          setError(
            err.response?.data?.message ||
              err.message ||
              "No se pudieron cargar los reportes",
          );
          setReports([]);
          setTotal(0);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [campaignId]);

  return (
    <>
      <div className="app-card p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
          {total > PREVIEW_LIMIT && (
            <button
              type="button"
              onClick={() => setShowAll(true)}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-medium text-brand-600 hover:bg-brand-50"
            >
              Ver todos <span aria-hidden="true">›</span>
            </button>
          )}
        </div>

        {loading ? (
          <p className="text-sm text-gray-500">Cargando reportes...</p>
        ) : error ? (
          <p className="text-sm text-red-600">{error}</p>
        ) : reports.length === 0 ? (
          <p className="text-sm text-gray-500">Sin reportes recientes</p>
        ) : (
          <div className="max-h-96 space-y-3 overflow-y-auto">
            {reports.map((report, index) => (
              <button
                key={report.id || index}
                type="button"
                onClick={() => setSelectedReportId(report.id)}
                className="w-full rounded-xl border border-gray-100 bg-gray-50 p-3 text-left transition hover:border-brand-200 hover:bg-brand-50/40"
              >
                <div className="flex items-center justify-between gap-3">
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                      reportStatusClass[report.status] ||
                      "bg-gray-100 text-gray-700"
                    }`}
                  >
                    {formatStatus(report.status)}
                  </span>
                  <span className="shrink-0 text-xs text-gray-500">
                    {formatDateTime(report.createdAt || report.created_at)}
                  </span>
                </div>
                <p className="mt-2 text-sm text-gray-700">
                  {report.votingBoothName ||
                    report.boothName ||
                    report.votingBooth?.name ||
                    "Puesto"}
                  {" · Mesa "}
                  {report.tableNumber ?? "-"}
                </p>
                {report.observations && (
                  <p className="mt-1 line-clamp-2 text-sm text-gray-500">
                    {report.observations}
                  </p>
                )}
              </button>
            ))}
          </div>
        )}
      </div>

      {showAll && campaignId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            className="absolute inset-0 bg-black/40"
            aria-label="Cerrar reportes"
            onClick={() => setShowAll(false)}
          />
          <div className="relative z-10 flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
            <div className="flex items-center justify-between gap-3 border-b border-gray-100 px-5 py-4">
              <h3 className="text-lg font-semibold text-gray-900">
                Reportes de la campaña
              </h3>
              <button
                type="button"
                onClick={() => setShowAll(false)}
                className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100"
                aria-label="Cerrar"
              >
                <XMarkIcon className="h-5 w-5" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <CampaignReportsPanel
                campaignId={campaignId}
                showFilters
                embedded
                limit={PAGE_SIZE}
              />
            </div>
          </div>
        </div>
      )}

      {selectedReportId && (
        <ReportDetailModal
          reportId={selectedReportId}
          onClose={() => setSelectedReportId(null)}
        />
      )}
    </>
  );
}
