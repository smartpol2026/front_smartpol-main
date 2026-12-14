import { useEffect, useRef, useState } from "react";
import { getElectionResults } from "../api/election-day";
import ElectionEvidencePreview from "./ElectionEvidencePreview";
import Pagination from "./Pagination";

const PAGE_SIZE = 20;

export default function ElectionResultsTable({ campaignId }) {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [evidence, setEvidence] = useState(null);
  const evidenceDialogRef = useRef(null);

  useEffect(() => {
    const dialog = evidenceDialogRef.current;
    if (evidence && !dialog.open) dialog.showModal();
  }, [evidence]);

  useEffect(() => {
    let active = true;
    getElectionResults(campaignId, { page, limit: PAGE_SIZE })
      .then((response) => {
        if (!Array.isArray(response?.data)) {
          throw new Error("La respuesta del listado de resultados no es válida.");
        }
        if (active) setResult(response);
      })
      .catch((err) => {
        if (active) setError(err.message || "No se pudieron cargar los resultados.");
      });
    return () => { active = false; };
  }, [campaignId, page, retry]);

  const changePage = (nextPage) => {
    if (nextPage === page) return;
    setResult(null);
    setError("");
    setEvidence(null);
    setPage(nextPage);
  };

  return (
    <>
      <dialog
        ref={evidenceDialogRef}
        aria-label="Imagen de evidencia del resultado"
        className="app-card m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-4xl overflow-y-auto p-4 backdrop:bg-black/50"
        onClose={() => setEvidence(null)}
      >
        {evidence && (
          <ElectionEvidencePreview
            key={evidence.id}
            evidenceUrl={evidence.evidenceUrl}
            title={`Evidencia · ${evidence.candidateName} · Mesa ${evidence.tableNumber}`}
            onClose={() => evidenceDialogRef.current.close()}
          />
        )}
      </dialog>
      <div className="overflow-x-auto rounded-xl border border-gray-200">
        <table className="w-full text-left text-sm">
          <thead className="bg-gray-50 text-gray-700">
            <tr>
              {["Candidato", "Puesto de votación", "Mesa", "Votos", "Evidencia"].map((column) => (
                <th key={column} scope="col" className="px-4 py-3">{column}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {result?.data.length ? result.data.map((row) => (
              <tr key={row.id}>
                <td className="px-4 py-3">{row.candidateName}</td>
                <td className="px-4 py-3">{row.votingBoothName}</td>
                <td className="px-4 py-3">{row.tableNumber}</td>
                <td className="px-4 py-3">{row.votes}</td>
                <td className="px-4 py-3">
                  {row.evidenceUrl ? (
                    <button
                      type="button"
                      aria-haspopup="dialog"
                      className="font-medium text-brand-700 hover:underline"
                      onClick={() => setEvidence(row)}
                    >
                      Ver imagen
                    </button>
                  ) : "Sin evidencia"}
                </td>
              </tr>
            )) : (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-gray-600">
                  {error ? (
                    <>
                      <p role="alert">{error}</p>
                      <button
                        type="button"
                        className="app-btn-ghost mt-2"
                        onClick={() => { setError(""); setRetry((value) => value + 1); }}
                      >
                        Reintentar
                      </button>
                    </>
                  ) : (
                    <p role="status">{result ? "No hay resultados registrados." : "Cargando resultados…"}</p>
                  )}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {result?.total > 0 && (
          <Pagination
            currentPage={result.page}
            totalPages={result.pages}
            totalItems={result.total}
            itemsPerPage={result.limit}
            onPageChange={changePage}
          />
        )}
      </div>
    </>
  );
}
