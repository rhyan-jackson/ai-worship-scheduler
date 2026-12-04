import { Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "./app/AppShell";
import { PeriodPage } from "./features/period/PeriodPage";
import { PublicationsPage } from "./features/publications/PublicationsPage";
import { SchedulePage } from "./features/schedule/SchedulePage";
import { TeamPage } from "./features/team/TeamPage";
import { TemplatesPage } from "./features/templates/TemplatesPage";
import { ToolsPage } from "./features/tools/ToolsPage";

export function App() {
  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<SchedulePage />} />
        <Route path="/periodo" element={<PeriodPage />} />
        <Route path="/equipe" element={<TeamPage />} />
        <Route path="/modelos" element={<TemplatesPage />} />
        <Route path="/publicacoes" element={<PublicationsPage />} />
        <Route path="/ferramentas" element={<ToolsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
}
