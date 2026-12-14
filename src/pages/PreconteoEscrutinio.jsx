import { useEffect, useRef, useState } from "react";
import { getAllCandidates } from "../api/candidates";
import { createElectionResult, getElectionResultCampaigns } from "../api/election-day";
import { getVotingBooths } from "../api/votingbooths";
import E14ReportsDialog from "../components/E14ReportsDialog";
import ElectionResultsTable from "../components/ElectionResultsTable";

const EMPTY_FIELDS = {
  party: "",
  candidateId: "",
  boothId: "",
  tableNumber: "",
  votes: "",
};

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MAX_IMAGE_BYTES = 50 * 1024 * 1024;
const positiveInteger = (value) => Number.isSafeInteger(Number(value)) && Number(value) > 0;

function resultErrorMessage(err) {
  const status = err.response?.status;
  const message = err.response?.data?.message;
  const detail = Array.isArray(message) ? message.join(". ") : message;
  switch (status) {
    case 400: return detail || "Revisa los datos y adjunta una imagen válida.";
    case 403: return "No tienes permiso para registrar resultados en esta campaña.";
    case 409: return "Ya existe un resultado para ese candidato, puesto y mesa en esta campaña. No se reemplazó el registro.";
    case 422: return detail || "El candidato debe pertenecer a la campaña y la mesa debe tener un testigo asignado.";
    case 413: return "La evidencia no puede superar los 50 MB.";
    default: return err.message || "No se pudo guardar el resultado.";
  }
}

export default function PreconteoEscrutinio() {
  const [campaigns, setCampaigns] = useState(null);
  const [campaignId, setCampaignId] = useState("");
  const [campaignError, setCampaignError] = useState("");
  const [campaignAttempt, setCampaignAttempt] = useState(0);
  const [resultsVersion, setResultsVersion] = useState(0);
  const [formOpen, setFormOpen] = useState(false);
  const [catalogs, setCatalogs] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState(EMPTY_FIELDS);
  const [evidence, setEvidence] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [success, setSuccess] = useState("");
  const [evidencePreview, setEvidencePreview] = useState("");
  const previewRef = useRef("");
  const dialogRef = useRef(null);
  const formRef = useRef(null);
  const savingRef = useRef(false);

  useEffect(() => {
    let active = true;
    getElectionResultCampaigns()
      .then((list) => {
        if (!Array.isArray(list)) {
          throw new Error("La respuesta del listado de campañas no es válida.");
        }
        if (!active) return;
        setCampaigns(list);
        if (list.length === 1) setCampaignId(String(list[0].id));
      })
      .catch((err) => {
        if (active) setCampaignError(err.message || "No se pudieron cargar las campañas.");
      });
    return () => { active = false; };
  }, [campaignAttempt]);

  useEffect(() => () => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
  }, []);

  const updateEvidencePreview = (file) => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = file?.type.startsWith("image/")
      ? URL.createObjectURL(file)
      : "";
    setEvidencePreview(previewRef.current);
  };

  const loadCatalogs = async () => {
    setLoading(true);
    setError("");
    try {
      const [candidates, boothResponse] = await Promise.all([
        getAllCandidates(),
        getVotingBooths(),
      ]);
      const booths = Array.isArray(boothResponse)
        ? boothResponse
        : boothResponse?.data;
      if (!Array.isArray(booths)) {
        throw new Error("No se pudieron leer los puestos de votación.");
      }
      setCatalogs({ candidates, booths });
    } catch (err) {
      setError(err.message || "No se pudieron cargar los catálogos.");
    } finally {
      setLoading(false);
    }
  };

  const openForm = () => {
    setSuccess("");
    dialogRef.current.showModal();
    setFormOpen(true);
    if (!loading) loadCatalogs();
  };

  const resetForm = () => {
    formRef.current.reset();
    formRef.current.elements.evidence.setCustomValidity("");
    setFields(EMPTY_FIELDS);
    setEvidence(null);
    setSaveError("");
    updateEvidencePreview(null);
    setFormOpen(false);
  };

  const selectedCampaign = campaigns?.find(({ id }) => String(id) === campaignId);
  const allCandidates = catalogs && selectedCampaign
    ? catalogs.candidates.filter((candidate) =>
        String(candidate.campaignId ?? candidate.campaign?.id) === campaignId,
      )
    : [];
  const booths = catalogs?.booths ?? [];
  const parties = [
    ...new Set(allCandidates.map(({ party }) => party?.trim()).filter(Boolean)),
  ].sort((a, b) => a.localeCompare(b, "es"));
  const candidates = fields.party
    ? allCandidates.filter(({ party }) => party?.trim() === fields.party)
    : [];
  const booth = booths.find(({ id }) => String(id) === fields.boothId);
  const tableCount = Number(booth?.mesas);
  const tables = Number.isSafeInteger(tableCount) && tableCount > 0
    ? Array.from({ length: tableCount }, (_, index) => index + 1)
    : [];
  const votes = Number(fields.votes);
  const canSave =
    !loading && !error && !saving && selectedCampaign &&
    [campaignId, fields.candidateId, fields.boothId, fields.tableNumber].every(positiveInteger) &&
    candidates.some(({ id }) => String(id) === fields.candidateId) &&
    tables.includes(Number(fields.tableNumber)) &&
    fields.votes !== "" && Number.isSafeInteger(votes) && votes >= 0 &&
    Boolean(evidence);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!canSave || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setSaveError("");
    try {
      const result = await createElectionResult({
        campaignId: Number(campaignId),
        candidateId: Number(fields.candidateId),
        votingBoothId: Number(fields.boothId),
        tableNumber: Number(fields.tableNumber),
        votes,
        evidence,
      });
      setSuccess(result?.id ? `Resultado guardado (ID: ${result.id}).` : "Resultado guardado.");
      setResultsVersion((version) => version + 1);
      dialogRef.current?.close();
    } catch (err) {
      setSaveError(resultErrorMessage(err));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <>
      <header className="mb-8">
        <p className="mb-2 text-sm text-gray-500">Día D</p>
        <h1 className="page-title">Preconteo y escrutinio</h1>
        <p className="text-gray-500 text-sm mt-2">Registro de resultados por mesa</p>
      </header>

      <section className="app-card p-6 sm:p-8" aria-labelledby="results-list-title">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 id="results-list-title" className="text-lg font-semibold text-gray-900">
            Resultados electorales
          </h2>
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
            <E14ReportsDialog campaignId={campaignId} campaignName={selectedCampaign?.name} />
            <button
              type="button"
              className="app-btn-primary"
              onClick={openForm}
              disabled={!selectedCampaign}
              aria-expanded={formOpen}
              aria-haspopup="dialog"
            >
              Registrar resultados
            </button>
          </div>
        </div>
        {campaignError ? (
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <p role="alert" className="text-sm text-red-700">{campaignError}</p>
            <button type="button" className="app-btn-ghost" onClick={() => {
              setCampaignError("");
              setCampaignAttempt((attempt) => attempt + 1);
            }}>
              Reintentar
            </button>
          </div>
        ) : !campaigns ? (
          <p role="status" className="mb-4 text-sm text-gray-500">Cargando campañas…</p>
        ) : !campaigns.length ? (
          <p className="mb-4 text-sm text-gray-500">No hay campañas habilitadas.</p>
        ) : (
          <label className="mb-4 block max-w-sm text-sm font-medium text-gray-700">
            Campaña
            <select
              className="app-input mt-2"
              value={campaignId}
              onChange={(event) => {
                setCampaignId(event.target.value);
                setSuccess("");
              }}
            >
              <option value="">Selecciona una campaña</option>
              {campaigns.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
        )}
        {success && <p role="status" className="mb-4 text-sm text-green-700">{success}</p>}
        {selectedCampaign && (
          <ElectionResultsTable key={`${campaignId}-${resultsVersion}`} campaignId={campaignId} />
        )}
      </section>

      <dialog
        ref={dialogRef}
        onClose={resetForm}
        onCancel={(event) => {
          if (savingRef.current) event.preventDefault();
        }}
        className="app-card m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-3xl overflow-y-auto backdrop:bg-black/50"
        aria-labelledby="results-title"
      >
        <div className="p-6 sm:p-8">
          <h2 id="results-title" className="mb-4 text-lg font-semibold text-gray-900">
            Registrar resultados
          </h2>
          {selectedCampaign && <p className="mb-4 text-sm text-gray-600">Campaña: {selectedCampaign.name}</p>}
          {loading && <p role="status" className="mb-4 text-sm">Cargando catálogos…</p>}
          {error && (
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <p role="alert" className="text-sm text-red-700">{error}</p>
              <button type="button" className="app-btn-ghost" onClick={loadCatalogs}>
                Reintentar
              </button>
            </div>
          )}
          <form ref={formRef} onSubmit={handleSubmit}>
            <fieldset disabled={saving || loading} className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-2 text-sm font-medium text-gray-700">
                <span>Partido</span>
                <select
                  className="app-input"
                  required
                  disabled={!parties.length}
                  name="party"
                  value={fields.party}
                  onChange={({ target }) =>
                    setFields({ ...fields, party: target.value, candidateId: "" })
                  }
                >
                  <option value="">{catalogs && !parties.length ? "No hay partidos disponibles" : "Selecciona un partido"}</option>
                  {parties.map((party) => <option key={party}>{party}</option>)}
                </select>
              </label>
              <label className="space-y-2 text-sm font-medium text-gray-700">
                <span>Candidato</span>
                <select
                  className="app-input"
                  required
                  disabled={!candidates.length}
                  name="candidateId"
                  value={fields.candidateId}
                  onChange={({ target }) =>
                    setFields({ ...fields, candidateId: target.value })
                  }
                >
                  <option value="">Selecciona un candidato</option>
                  {candidates.map(({ id, name }) => (
                    <option key={id} value={id}>{name}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-2 text-sm font-medium text-gray-700">
                <span>Puesto de votación</span>
                <select
                  className="app-input"
                  required
                  disabled={!booths.length}
                  name="votingBoothId"
                  value={fields.boothId}
                  onChange={({ target }) =>
                    setFields({ ...fields, boothId: target.value, tableNumber: "" })
                  }
                >
                  <option value="">{catalogs && !booths.length ? "No hay puestos disponibles" : "Selecciona un puesto"}</option>
                  {booths.map(({ id, name, municipality }) => (
                    <option key={id} value={id}>
                      {name}{municipality?.name ? ` — ${municipality.name}` : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-2 text-sm font-medium text-gray-700">
                <span>Mesa</span>
                <select
                  className="app-input"
                  aria-describedby="result-table-hint"
                  required
                  disabled={!tables.length}
                  name="tableNumber"
                  value={fields.tableNumber}
                  onChange={({ target }) =>
                    setFields({ ...fields, tableNumber: target.value })
                  }
                >
                  <option value="">{booth && !tables.length ? "Este puesto no tiene mesas disponibles" : "Selecciona una mesa"}</option>
                  {tables.map((table) => <option key={table} value={table}>Mesa {table}</option>)}
                </select>
                <span id="result-table-hint" className="block text-xs font-normal text-gray-500">
                  La mesa debe tener un testigo asignado en la campaña.
                </span>
              </label>
              <label className="space-y-2 text-sm font-medium text-gray-700">
                <span>Votos</span>
                <input
                  className="app-input"
                  name="votes"
                  type="number"
                  min="0"
                  step="1"
                  required
                  value={fields.votes}
                  onChange={({ target }) => setFields({ ...fields, votes: target.value })}
                />
              </label>
              <label className="space-y-2 text-sm font-medium text-gray-700">
                <span>Adjuntar evidencia (imagen obligatoria)</span>
                <input
                  className="app-input"
                  name="evidence"
                  type="file"
                  accept={IMAGE_TYPES.join(",")}
                  required
                  onChange={({ target }) => {
                    const file = target.files?.[0];
                    const validationError = file && (
                      !IMAGE_TYPES.includes(file.type) ? "Selecciona una imagen JPEG, PNG, WebP o GIF."
                        : file.size > MAX_IMAGE_BYTES ? "La imagen no puede superar los 50 MB."
                          : file.size === 0 ? "La imagen está vacía." : ""
                    );
                    if (validationError) {
                      target.value = "";
                      target.setCustomValidity(validationError);
                      target.reportValidity();
                      setEvidence(null);
                      updateEvidencePreview(null);
                      return;
                    }
                    target.setCustomValidity("");
                    setEvidence(file ?? null);
                    updateEvidencePreview(file);
                  }}
                />
              </label>
            </fieldset>
            {evidencePreview && (
              <img
                src={evidencePreview}
                alt="Vista previa de la evidencia seleccionada"
                className="mt-4 max-h-64 max-w-full rounded-lg border border-gray-200 object-contain"
              />
            )}
            {saveError && <p role="alert" className="mt-4 text-sm text-red-700">{saveError}</p>}
            <div className="mt-4 flex flex-wrap gap-3">
              <button
                type="button"
                className="app-btn-ghost"
                disabled={saving}
                onClick={() => dialogRef.current.close()}
              >
                Cancelar
              </button>
              <button type="submit" className="app-btn-primary" disabled={!canSave}>
                {saving ? "Guardando…" : "Guardar resultados"}
              </button>
            </div>
          </form>
        </div>
      </dialog>
    </>
  );
}
