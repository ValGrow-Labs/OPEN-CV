// Entry of m1c.html: the approved MilliMesh interface on the live engine (Milestone 1C positioning test).
// Its own page and stylesheet, so the approved design (Tailwind, Sora/Manrope) never touches the rest of the app.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/sora";
import "@fontsource-variable/manrope";
import "./styles.css";
import { ReferenceApp } from "./ReferenceApp";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ReferenceApp />
  </StrictMode>,
);
