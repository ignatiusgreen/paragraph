import { Board, NewProject, PageHead, DoneProjects } from "@/components/ui";
import { loadPrivacy } from "@/lib/privacy";
import { getClients, getProjects, getTodos } from "@/lib/data";
import { STAGES } from "@/lib/types";

export default async function Narrative() {
  await loadPrivacy();
  const [projects, clients, todos] = await Promise.all([getProjects(), getClients(), getTodos()]);
  return (
    <>
      <PageHead section="narrative" title="Narrative">
        <NewProject kind="narrative" clients={clients} />
      </PageHead>
      <Board kind="narrative" stages={STAGES.narrative} projects={projects} clients={clients} todos={todos} list />
      <DoneProjects kind="narrative" clients={clients} />
    </>
  );
}
