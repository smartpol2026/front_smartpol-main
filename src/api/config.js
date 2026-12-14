// config.js
//export const API_URL = 'https://smartpol-v2-api.smartpol.com.co';
export const API_URL = import.meta.env.VITE_API_URL ?? 'https://smartpol-v2-api.smartpol.com.co';

/**
 * Obtiene el token JWT del localStorage
 */
export function getToken() {
  return localStorage.getItem('access_token');
}

/**
 * Debug: Print all localStorage auth data
 */
export function debugAuthStorage() {
  // Debug function - logs removed in production
}

/**
 * Crea headers para las peticiones con autenticación
 */
export function getAuthHeaders(additionalHeaders = {}) {
  const token = getToken();
  const headers = {
    'Content-Type': 'application/json',
    ...additionalHeaders,
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  return headers;
}

/**
 * Función auxiliar para realizar llamadas a la API con manejo de errores centralizado
 * @param {string} url - URL de la API
 * @param {Object} options - Opciones de fetch
 * @param {string} actionName - Nombre de la acción para mensajes
 * @returns {Promise}
 */
export async function apiCall(url, options = {}, actionName = 'request') {
  const response = await fetch(url, options);

  if (!response.ok) {
    let errorData;
    try {
      errorData = await response.json();
    } catch {
      errorData = { message: `Error al ${actionName}` };
    }

    const error = new Error(errorData?.message || `Error al ${actionName}`);
    error.response = {
      status: response.status,
      data: errorData,
    };
    throw error;
  }

  // La ausencia de Content-Length no significa que la respuesta esté vacía.
  if (response.status === 204 || response.headers.get('content-length') === '0') {
    return { success: true };
  }

  try {
    return await response.json();
  } catch {
    return { success: true };
  }
}
