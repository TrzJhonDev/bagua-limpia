import { RouteLoadingState } from "../../components/route-loading-state";

export default function AdminLoading() {
  return (
    <RouteLoadingState
      title="Preparando el panel administrativo"
      description="Estamos organizando la información operativa de la municipalidad."
    />
  );
}
