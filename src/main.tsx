import { createRoot } from "react-dom/client";

void import("./Workspace").then(
  ({ Workspace }) =>
    createRoot(document.getElementById("root")!).render(<Workspace />),
  () =>
    document
      .querySelector(".workspace-start")
      ?.dispatchEvent(new Event("workspace-load-error")),
);
