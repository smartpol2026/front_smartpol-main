import ElectionResultsTable from "../components/ElectionResultsTable";
import { useUser } from "../context/UserContext";

export default function ResultadosPreconteo() {
  const { user } = useUser();
  const campaignId = user?.campaignIds?.[0];
  const campaign = user?.campaigns?.find(({ id }) => String(id) === String(campaignId));

  return (
    <>
      <header className="mb-8">
        <p className="mb-2 text-sm text-gray-500">Día D</p>
        <h1 className="page-title">Resultados preconteo</h1>
        <p className="mt-2 text-sm text-gray-500">
          Resultados y evidencias registrados por los digitadores
        </p>
      </header>

      <section className="app-card p-6 sm:p-8" aria-labelledby="preconteo-results-title">
        <h2 id="preconteo-results-title" className="mb-4 text-lg font-semibold text-gray-900">
          {campaign?.name || "Resultados de la campaña"}
        </h2>
        {campaignId ? (
          <ElectionResultsTable key={campaignId} campaignId={campaignId} />
        ) : (
          <p className="text-sm text-gray-600">No tienes una campaña asignada.</p>
        )}
      </section>
    </>
  );
}
