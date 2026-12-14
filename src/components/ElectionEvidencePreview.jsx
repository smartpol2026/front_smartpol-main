import { useEffect, useRef, useState } from "react";
import { API_URL, getToken } from "../api/config";
import { resolveElectionDayEvidenceUrl } from "../api/election-day";

function imageExtension(type) {
  const subtype = type.toLowerCase().split(";")[0].split("/")[1];
  if (subtype === "jpeg") return "jpg";
  if (subtype === "svg+xml") return "svg";
  return /^[a-z0-9]+$/.test(subtype ?? "") ? subtype : "";
}

export default function ElectionEvidencePreview({ evidenceUrl, title, onClose, downloadName }) {
  const [src, setSrc] = useState("");
  const [error, setError] = useState("");
  const [extension, setExtension] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const previewRef = useRef(null);

  useEffect(() => {
    previewRef.current?.scrollIntoView({ block: "nearest" });
    const controller = new AbortController();
    let objectUrl;

    async function loadImage() {
      try {
        const url = new URL(resolveElectionDayEvidenceUrl(evidenceUrl), window.location.origin);
        if (!["http:", "https:"].includes(url.protocol)) {
          throw new Error("La URL de la evidencia no es válida.");
        }
        if (url.origin !== new URL(API_URL, window.location.origin).origin) {
          // La URL externa se abre directamente, sin enviar el JWT.
          setSrc(url.href);
          return;
        }
        const token = getToken();
        const response = await fetch(url, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(`No se pudo abrir la evidencia (${response.status}).`);
        }
        const image = await response.blob();
        if (controller.signal.aborted) return;
        if (!image.type.startsWith("image/")) {
          throw new Error("La evidencia de este registro no es una imagen.");
        }
        objectUrl = URL.createObjectURL(image);
        setExtension(imageExtension(image.type));
        setSrc(objectUrl);
      } catch (err) {
        if (!controller.signal.aborted) setError(err.message);
      }
    }

    loadImage();
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [evidenceUrl]);

  const downloadImage = async () => {
    setDownloadError("");
    setDownloading(true);
    try {
      // Reutilizar la imagen autenticada que ya está en el visor.
      let downloadUrl = src;
      let fileExtension = extension;
      if (!src.startsWith("blob:")) {
        const response = await fetch(src, { credentials: "omit" });
        if (!response.ok) throw new Error();
        const image = await response.blob();
        if (!image.type.startsWith("image/")) throw new Error();
        fileExtension = imageExtension(image.type);
        const externalBlobUrl = URL.createObjectURL(image);
        downloadUrl = externalBlobUrl;
        window.setTimeout(() => URL.revokeObjectURL(externalBlobUrl), 30_000);
      }

      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = fileExtension ? `${downloadName}.${fileExtension}` : downloadName;
      document.body.append(link);
      link.click();
      link.remove();
    } catch {
      setDownloadError("No se pudo descargar la imagen.");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <section ref={previewRef} className="mb-4 rounded-xl border border-gray-200 p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{title}</h3>
        <div className="flex flex-wrap gap-2">
          {downloadName && src && !error && (
            <button type="button" className="app-btn-primary" onClick={downloadImage} disabled={downloading}>
              {downloading ? "Descargando…" : "Descargar"}
            </button>
          )}
          <button type="button" className="app-btn-ghost" onClick={onClose}>
            Cerrar imagen
          </button>
        </div>
      </div>
      {downloadError && <p role="alert" className="text-sm text-red-700">{downloadError}</p>}
      {error ? (
        <p role="alert" className="text-sm text-red-700">{error}</p>
      ) : src ? (
        <img
          src={src}
          alt={title}
          className="mx-auto max-h-[45dvh] max-w-full object-contain"
          onError={() => setError("No se pudo mostrar la imagen.")}
        />
      ) : (
        <p role="status" className="text-sm text-gray-500">Cargando imagen…</p>
      )}
    </section>
  );
}
