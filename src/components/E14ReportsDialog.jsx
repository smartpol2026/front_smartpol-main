import { useEffect, useRef, useState } from "react";
import { getCampaignReports } from "../api/election-day";
import ElectionEvidencePreview from "./ElectionEvidencePreview";
import Pagination from "./Pagination";

const PAGE_SIZE = 20;

function CampaignReports({ campaignId }) {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [selectedReport, setSelectedReport] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    getCampaignReports(campaignId, { page, limit: PAGE_SIZE, isE14: true })
      .then((response) => {
        if (!Array.isArray(response?.data)) {
          throw new Error("La respuesta del listado de reportes no es válida.");
        }
        if (active) setResult(response);
      })
      .catch((err) => {
        if (active) setError(err.message || "No se pudieron consultar los reportes.");
      });
    return () => { active = false; };
  }, [campaignId, page, attempt]);

  const changePage = (nextPage) => {
    if (nextPage === page) return;
    setResult(null);
    setError("");
    setSelectedReport(null);
    setPage(nextPage);
  };

  const reports = (result?.data ?? []).filter((report) => report.isE14 === true);
  const unsupportedFilter = result && reports.length !== result.data?.length;

  return (
    <>
      {selectedReport && (
        <ElectionEvidencePreview
          key={selectedReport.id}
          evidenceUrl={selectedReport.evidenceUrl}
          title={`Evidencia E-14 · Mesa ${selectedReport.tableNumber}`}
          downloadName={`E-14-${selectedReport.id}`}
          onClose={() => setSelectedReport(null)}
        />
      )}
      <div className="overflow-x-auto rounded-xl border border-gray-200">
        <table className="w-full text-left text-sm">
          <thead className="bg-gray-50 text-gray-700">
            <tr>
              <th scope="col" className="px-4 py-3">Puesto</th>
              <th scope="col" className="px-4 py-3">Mesa</th>
              <th scope="col" className="px-4 py-3">Testigo</th>
              <th scope="col" className="px-4 py-3">Evidencia</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {error || !result || unsupportedFilter || !reports.length ? (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-gray-600">
                  {error ? (
                    <>
                      <p role="alert">{error}</p>
                      <button
                        type="button"
                        className="app-btn-ghost mt-2"
                        onClick={() => { setError(""); setAttempt((value) => value + 1); }}
                      >
                        Reintentar
                      </button>
                    </>
                  ) : (
                    <p role="status">
                      {!result ? "Cargando reportes…"
                        : unsupportedFilter ? "El listado aún no devuelve exclusivamente reportes E-14."
                          : "No hay reportes E-14 para esta campaña."}
                    </p>
                  )}
                </td>
              </tr>
            ) : reports.map((report) => (
              <tr key={report.id}>
                <td className="px-4 py-3">{report.votingBooth?.name ?? "—"}</td>
                <td className="px-4 py-3">{report.tableNumber ?? "—"}</td>
                <td className="px-4 py-3">{report.createdByUser?.email ?? "—"}</td>
                <td className="px-4 py-3">
                  {report.evidenceUrl ? (
                    <button
                      type="button"
                      className="font-medium text-brand-700 hover:underline"
                      onClick={() => setSelectedReport(report)}
                    >
                      Ver imagen
                    </button>
                  ) : "Sin evidencia"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!unsupportedFilter && result?.total > 0 && (
          <Pagination
            currentPage={page}
            totalPages={result.pages}
            onPageChange={changePage}
            totalItems={result.total}
            itemsPerPage={result.limit ?? PAGE_SIZE}
          />
        )}
      </div>
    </>
  );
}

export default function E14ReportsDialog({ campaignId, campaignName }) {
  const dialogRef = useRef(null);
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        className="app-btn-ghost"
        aria-haspopup="dialog"
        disabled={!campaignId}
        onClick={() => { dialogRef.current.showModal(); setOpen(true); }}
      >
        Consultar E-14
      </button>
      <dialog
        ref={dialogRef}
        aria-labelledby="e14-dialog-title"
        className="app-card m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-4xl overflow-y-auto p-6 backdrop:bg-black/50"
        onClose={() => setOpen(false)}
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 id="e14-dialog-title" className="text-lg font-semibold">Consultar E14</h2>
          <button type="button" className="app-btn-ghost" onClick={() => dialogRef.current.close()}>
            Cerrar
          </button>
        </div>
        {campaignName && <p className="mb-4 text-sm text-gray-600">Campaña: {campaignName}</p>}
        {open && campaignId && <CampaignReports key={campaignId} campaignId={campaignId} />}
      </dialog>
    </>
  );
}
