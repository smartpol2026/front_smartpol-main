import { Navigate } from "react-router-dom";
import { usePermission } from "../hooks/usePermission";
import { useUser } from "../context/UserContext";

const ROLE_WITNESS = 8;

/**
 * Redirección inicial según permisos del usuario.
 * Solo el director puede entrar al Tablero; Superadmin no usa Mi mesa.
 */
export default function AppRedirect() {
  const { can } = usePermission();
  const { user, permissions, isLoading } = useUser();
  const isSuperadmin = user?.roleId === 1;
  const isWitness = user?.roleId === ROLE_WITNESS;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <div className="text-center">
          <div className="mx-auto mb-4 h-12 w-12 animate-spin rounded-full border-b-2 border-brand-500"></div>
          <p className="text-gray-600">Cargando permisos...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/" replace />;
  }

  // Testigo: prioridad a Mi mesa
  if (isWitness && can("my-table:read")) {
    return <Navigate to="mi-mesa" replace />;
  }

  if (can("dashboard:read")) {
    return <Navigate to="dashboard" replace />;
  }
  if (user.roleId === 7 && can("control-board:read")) {
    return <Navigate to="tablero-control" replace />;
  }
  if (!isSuperadmin && can("my-table:read")) {
    return <Navigate to="mi-mesa" replace />;
  }
  if (can("voting:access")) {
    return <Navigate to="dia-d/registro" replace />;
  }
  if (can("voters:read")) {
    return <Navigate to="votantes" replace />;
  }

  // Sin permisos cargados o sin acceso a ninguna vista
  if (permissions.length === 0) {
    return <Navigate to="/forbidden" replace />;
  }

  return <Navigate to="/forbidden" replace />;
}
