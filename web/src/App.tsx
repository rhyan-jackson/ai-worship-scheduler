import { Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "./app/AppShell";
import { DraftGuardProvider } from "./app/draft-guard";
import { RequirePeriod } from "./app/RequirePeriod";
import { PeriodPage } from "./features/period/PeriodPage";
import { PublicationsPage } from "./features/publications/PublicationsPage";
import { PublishPage } from "./features/publications/PublishPage";
import { SchedulePage } from "./features/schedule/SchedulePage";
import { TeamPage } from "./features/team/TeamPage";
import { TemplatesPage } from "./features/templates/TemplatesPage";
import { ToolsPage } from "./features/tools/ToolsPage";

export function App() {
  return (
    <DraftGuardProvider>
      <AppShell>
        <Routes>
          <Route path="/" element={<RequirePeriod><SchedulePage /></RequirePeriod>} />
          <Route path="/periodo" element={<PeriodPage />} />
          <Route path="/equipe" element={<TeamPage />} />
          <Route path="/publicar" element={<RequirePeriod><PublishPage /></RequirePeriod>} />
          <Route path="/publicacoes" element={<PublicationsPage />} />
          <Route path="/modelos" element={<TemplatesPage />} />
          <Route path="/ferramentas" element={<ToolsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AppShell>
    </DraftGuardProvider>
  );
}
