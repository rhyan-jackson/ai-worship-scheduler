import { Navigate, Outlet, Route, Routes } from "react-router-dom";
import { AppShell } from "./app/AppShell";
import { DraftGuardProvider } from "./app/draft-guard";
import { RequirePeriod } from "./app/RequirePeriod";
import { LandingPage } from "./features/landing/LandingPage";
import { PeriodPage } from "./features/period/PeriodPage";
import { HistoryPage } from "./features/publications/HistoryPage";
import { PublishPage } from "./features/publications/PublishPage";
import { ReceiptPage } from "./features/publications/ReceiptPage";
import { SchedulePage } from "./features/schedule/SchedulePage";
import { TeamPage } from "./features/team/TeamPage";
import { TemplatesPage } from "./features/templates/TemplatesPage";
import { ToolsPage } from "./features/tools/ToolsPage";

export function App() {
  return (
    <DraftGuardProvider>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/publicado/:periodId" element={<ReceiptPage />} />
        <Route element={<AppShell><Outlet /></AppShell>}>
          <Route path="/escala" element={<RequirePeriod><SchedulePage /></RequirePeriod>} />
          <Route path="/periodo" element={<PeriodPage />} />
          <Route path="/equipe" element={<TeamPage />} />
          <Route path="/publicar" element={<RequirePeriod><PublishPage /></RequirePeriod>} />
          <Route path="/historico" element={<HistoryPage />} />
          <Route path="/publicacoes" element={<Navigate to="/historico" replace />} />
          <Route path="/modelos" element={<TemplatesPage />} />
          <Route path="/ferramentas" element={<ToolsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </DraftGuardProvider>
  );
}
