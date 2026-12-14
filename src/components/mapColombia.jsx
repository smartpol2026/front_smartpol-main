import { useEffect, useMemo, useState } from "react";
import * as L from "leaflet";
import {
  CircleMarker,
  GeoJSON,
  MapContainer,
  Popup,
  useMap,
} from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { getControlBoardMapPoints } from "../api/election-day";

const DEFAULT_CENTER = [4.5709, -74.2973];
const DEPARTMENTS_GEO_URL =
  "/geo/col_departamentos_inset_nacional.geojson.json";
const MUNICIPALITIES_GEO_URL =
  "/geo/municipios/col_municipios_inset_nacional.geojson.json";

const STATUS_COLORS = {
  apertura: "#0ea5e9",
  en_operacion: "#f59e0b",
  operativo: "#10b981",
  cierre: "#8b5cf6",
  sin_reporte: "#9ca3af",
};

let departmentsCachePromise = null;
let municipalitiesCachePromise = null;

function featureProperties(feature) {
  return feature?.properties || {};
}

function propertyValue(feature, keys) {
  const properties = featureProperties(feature);
  const wanted = new Set(keys.map((key) => key.toLowerCase()));
  for (const key of keys) {
    const match = Object.entries(properties).find(
      ([propKey]) => propKey.toLowerCase() === key.toLowerCase(),
    );
    if (match) return match[1];
  }
  const entry = Object.entries(properties).find(([key]) =>
    wanted.has(key.toLowerCase()),
  );
  return entry?.[1];
}

function normalizeCode(value, size) {
  if (value == null || value === "") return "";
  const digits = String(value).replace(/\D/g, "");
  if (!digits) return "";
  return digits.padStart(size, "0").slice(-size);
}

function featureDepartmentCode(feature) {
  return normalizeCode(
    propertyValue(feature, [
      "divipola_dep",
      "cod_dpto",
      "dpto_ccdgo",
      "departmentcode",
    ]),
    2,
  );
}

function featureMunicipalityCode(feature) {
  return normalizeCode(
    propertyValue(feature, [
      "divipola_mun",
      "mpio_ccdgo",
      "cod_mpio",
      "divipola",
      "municipalitycode",
    ]),
    5,
  );
}

function featureName(feature) {
  return (
    propertyValue(feature, [
      "mpio_nombre",
      "dpto_nombre",
      "nombre",
      "name",
      "nom_dpto",
      "nom_mpio",
      "municipalityname",
      "departmentname",
    ]) || "Sin nombre"
  );
}

function asFeatureCollection(value) {
  if (!value) return { type: "FeatureCollection", features: [] };
  if (value.type === "FeatureCollection") return value;
  if (value.type === "Feature") {
    return { type: "FeatureCollection", features: [value] };
  }
  return { type: "FeatureCollection", features: [] };
}

function cloneFeature(feature) {
  if (!feature) return null;
  return {
    type: "Feature",
    properties: { ...(feature.properties || {}) },
    geometry: feature.geometry,
  };
}

async function fetchDepartmentsGeo() {
  if (!departmentsCachePromise) {
    departmentsCachePromise = fetch(DEPARTMENTS_GEO_URL)
      .then(async (response) => {
        if (!response.ok) {
          throw new Error("No se pudo cargar el mapa de Colombia");
        }
        return asFeatureCollection(await response.json());
      })
      .catch((err) => {
        departmentsCachePromise = null;
        throw err;
      });
  }
  return departmentsCachePromise;
}

async function fetchMunicipalitiesGeo() {
  if (!municipalitiesCachePromise) {
    municipalitiesCachePromise = fetch(MUNICIPALITIES_GEO_URL)
      .then(async (response) => {
        if (!response.ok) {
          throw new Error("No se pudo cargar el mapa de municipios");
        }
        return asFeatureCollection(await response.json());
      })
      .catch((err) => {
        municipalitiesCachePromise = null;
        throw err;
      });
  }
  return municipalitiesCachePromise;
}

function FitBounds({ geoJson, maxZoom = 10 }) {
  const map = useMap();

  useEffect(() => {
    if (!geoJson?.features?.length) return undefined;

    const layer = L.geoJSON(geoJson);
    const bounds = layer.getBounds();
    if (!bounds?.isValid()) return undefined;

    const frame = window.requestAnimationFrame(() => {
      map.invalidateSize();
      map.fitBounds(bounds, { padding: [28, 28], maxZoom });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [geoJson, map, maxZoom]);

  return null;
}

function InvalidateMapSize() {
  const map = useMap();

  useEffect(() => {
    const container = map.getContainer();
    if (!container) return undefined;

    const refresh = () => map.invalidateSize();
    refresh();

    const observer = new ResizeObserver(refresh);
    observer.observe(container.parentElement || container);
    window.addEventListener("resize", refresh);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", refresh);
    };
  }, [map]);

  return null;
}

function statusLabel(status) {
  return (
    {
      apertura: "Apertura",
      en_operacion: "En operación",
      operativo: "Operativo",
      cierre: "Cierre",
      sin_reporte: "Sin reporte",
    }[status] || String(status || "Sin reporte").replace(/_/g, " ")
  );
}

function toWholePeople(value) {
  if (value == null || value === "") return null;
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  return Math.round(num);
}

/** Participación evidenciada del punto (conteo y % vs cupo DIVIPOLE). */
function formatPointParticipation(point) {
  const reported = toWholePeople(
    point?.estimatedParticipation ??
      point?.evidencedParticipation ??
      point?.participation,
  );
  const cupo = toWholePeople(point?.totalDivipol ?? point?.total_por_mesa);

  if (reported == null && cupo == null) return null;

  if (reported != null && cupo != null && cupo > 0) {
    const pct = Math.min(100, Math.round((reported / cupo) * 100));
    return `${pct}% (${reported} de ${cupo} personas)`;
  }

  if (reported != null) return `${reported} personas`;
  return `Cupo: ${cupo} personas`;
}

export default function MapColombia() {
  const [level, setLevel] = useState("country");
  const [departmentCode, setDepartmentCode] = useState("");
  const [departmentName, setDepartmentName] = useState("");
  const [municipalityCode, setMunicipalityCode] = useState("");
  const [municipalityName, setMunicipalityName] = useState("");
  const [departmentsGeo, setDepartmentsGeo] = useState(null);
  const [municipalitiesGeo, setMunicipalitiesGeo] = useState(null);
  const [mapPoints, setMapPoints] = useState([]);
  const [loadingGeo, setLoadingGeo] = useState(true);
  const [loadingPoints, setLoadingPoints] = useState(false);
  const [error, setError] = useState("");
  const [viewKey, setViewKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      setLoadingGeo(true);
      setError("");
      try {
        const [departments, municipalities] = await Promise.all([
          fetchDepartmentsGeo(),
          fetchMunicipalitiesGeo(),
        ]);
        if (cancelled) return;
        setDepartmentsGeo(departments);
        setMunicipalitiesGeo(municipalities);
      } catch (err) {
        if (!cancelled) {
          setDepartmentsGeo(null);
          setMunicipalitiesGeo(null);
          setError(err.message || "No se pudo cargar el mapa");
        }
      } finally {
        if (!cancelled) setLoadingGeo(false);
      }
    };

    bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  const geoJson = useMemo(() => {
    if (level === "country") return departmentsGeo;

    if (!municipalitiesGeo || !departmentCode) return null;

    const inDepartment = municipalitiesGeo.features.filter(
      (feature) => featureDepartmentCode(feature) === departmentCode,
    );

    if (level === "department") {
      return {
        type: "FeatureCollection",
        features: inDepartment,
      };
    }

    if (level === "municipality" && municipalityCode) {
      const selected = inDepartment.filter(
        (feature) => featureMunicipalityCode(feature) === municipalityCode,
      );
      return {
        type: "FeatureCollection",
        features: selected,
      };
    }

    return {
      type: "FeatureCollection",
      features: inDepartment,
    };
  }, [
    departmentsGeo,
    municipalitiesGeo,
    level,
    departmentCode,
    municipalityCode,
  ]);

  useEffect(() => {
    let cancelled = false;

    const loadPoints = async () => {
      setLoadingPoints(true);
      try {
        const params = {};
        if (departmentCode) params.departmentCode = departmentCode;
        if (level === "municipality" && municipalityCode) {
          params.municipalityCode = municipalityCode;
        }

        const response = await getControlBoardMapPoints(params);
        if (cancelled) return;

        const points = Array.isArray(response)
          ? response
          : response?.data || response?.points || [];
        setMapPoints(Array.isArray(points) ? points : []);
      } catch (err) {
        if (!cancelled) {
          setMapPoints([]);
          setError(
            err.response?.data?.message ||
              err.message ||
              "No se pudieron cargar los puntos del mapa",
          );
        }
      } finally {
        if (!cancelled) setLoadingPoints(false);
      }
    };

    loadPoints();
    return () => {
      cancelled = true;
    };
  }, [level, departmentCode, municipalityCode]);

  const handleDepartmentClick = (feature) => {
    const code = featureDepartmentCode(feature);
    if (!code) return;
    setDepartmentCode(code);
    setDepartmentName(featureName(feature));
    setMunicipalityCode("");
    setMunicipalityName("");
    setLevel("department");
    setViewKey((key) => key + 1);
    setError("");
  };

  const handleMunicipalityClick = (feature) => {
    const code = featureMunicipalityCode(feature);
    if (!code) return;
    setMunicipalityCode(code);
    setMunicipalityName(featureName(feature));
    setLevel("municipality");
    setViewKey((key) => key + 1);
    setError("");
  };

  const goTo = (nextLevel) => {
    if (nextLevel === "country") {
      setDepartmentCode("");
      setDepartmentName("");
      setMunicipalityCode("");
      setMunicipalityName("");
      setLevel("country");
      setViewKey((key) => key + 1);
      setError("");
      return;
    }

    if (nextLevel === "department") {
      setMunicipalityCode("");
      setMunicipalityName("");
      setLevel("department");
      setViewKey((key) => key + 1);
      setError("");
    }
  };

  const pointCoordinates = (point) => {
    const latitude = Number(point.latitude ?? point.lat);
    const longitude = Number(point.longitude ?? point.lng ?? point.lon);
    return Number.isFinite(latitude) && Number.isFinite(longitude)
      ? [latitude, longitude]
      : null;
  };

  const fitMaxZoom = level === "municipality" ? 13 : level === "department" ? 9 : 6;
  const loading = loadingGeo || loadingPoints;
  const hasGeometry = Boolean(geoJson?.features?.length);

  return (
    <div className="app-card flex h-full min-h-[32rem] flex-col overflow-hidden p-5">
      <div className="mb-4 flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm text-gray-600">
          <button
            type="button"
            onClick={() => goTo("country")}
            className="hover:text-brand-600"
          >
            Colombia
          </button>
          {departmentCode && (
            <>
              <span>›</span>
              <button
                type="button"
                onClick={() => goTo("department")}
                className="hover:text-brand-600"
              >
                {departmentName || departmentCode}
              </button>
            </>
          )}
          {municipalityCode && (
            <>
              <span>›</span>
              <span className="font-semibold text-gray-900">
                {municipalityName || municipalityCode}
              </span>
            </>
          )}
        </div>
        {loading && (
          <span className="text-xs text-gray-500">Cargando mapa...</span>
        )}
      </div>

      {error && (
        <div className="mb-4 shrink-0 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          {error}
        </div>
      )}

      {!loadingGeo && !hasGeometry && !error && (
        <div className="mb-4 shrink-0 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          No hay geometría para esta vista.
        </div>
      )}

      <div className="relative min-h-[20rem] flex-1">
        <MapContainer
          key={`map-${viewKey}`}
          center={DEFAULT_CENTER}
          zoom={5}
          scrollWheelZoom
          className="absolute inset-0 h-full w-full bg-transparent"
        >
          <InvalidateMapSize />
          {hasGeometry && (
            <FitBounds geoJson={geoJson} maxZoom={fitMaxZoom} />
          )}
          {hasGeometry && (
            <GeoJSON
              key={`layer-${viewKey}-${level}-${departmentCode}-${municipalityCode}`}
              data={geoJson}
              style={() => ({
                fillColor: "#f3f4f6",
                fillOpacity: 0.8,
                color: "#111111",
                weight: 1,
              })}
              eventHandlers={{
                click: (event) => {
                  const feature = cloneFeature(event.layer?.feature);
                  if (!feature) return;
                  if (level === "country") {
                    handleDepartmentClick(feature);
                  } else if (level === "department") {
                    handleMunicipalityClick(feature);
                  }
                },
                mouseover: (event) => {
                  if (level === "municipality") return;
                  event.layer.setStyle({ fillColor: "#d1d5db" });
                },
                mouseout: (event) => {
                  if (level === "municipality") return;
                  event.layer.setStyle({ fillColor: "#f3f4f6" });
                },
              }}
            />
          )}
          {mapPoints.map((point, index) => {
            const coordinates = pointCoordinates(point);
            if (!coordinates) return null;
            const status = point.status || "sin_reporte";
            return (
              <CircleMarker
                key={
                  point.id ||
                  `${point.votingBoothId}-${point.tableNumber}-${index}`
                }
                center={coordinates}
                radius={7}
                pathOptions={{
                  color: "#ffffff",
                  weight: 2,
                  fillColor: STATUS_COLORS[status] || STATUS_COLORS.sin_reporte,
                  fillOpacity: 1,
                }}
              >
                <Popup>
                  <div className="space-y-1 text-sm">
                    <p className="font-semibold">
                      {point.name ||
                        point.votingBoothName ||
                        point.boothName ||
                        "Puesto"}
                    </p>
                    <p>Estado: {statusLabel(status)}</p>
                    <p>
                      Participación evidenciada:{" "}
                      {formatPointParticipation(point) || "-"}
                    </p>
                    <p>
                      Novedades:{" "}
                      {point.hasNovelties
                        ? "Sí"
                        : (point.noveltiesCount ?? 0) > 0
                          ? point.noveltiesCount
                          : "No"}
                    </p>
                  </div>
                </Popup>
              </CircleMarker>
            );
          })}
        </MapContainer>
      </div>
    </div>
  );
}
