import { Board, NewProject, PageHead } from "@/components/ui";
import { loadPrivacy } from "@/lib/privacy";
import { getClients, getProjects, getTodos } from "@/lib/data";
import { STAGES } from "@/lib/types";

export default async function Architecture() {
  await loadPrivacy();
  const [projects, clients, todos] = await Promise.all([getProjects(), getClients(), getTodos()]);
  return (
    <>
      <PageHead section="architecture" title="Architecture" sub="Architecture projects, from research and design through construction and finishes.">
        <NewProject kind="architecture" clients={clients} />
      </PageHead>
      <Board kind="architecture" stages={STAGES.architecture} projects={projects} clients={clients} todos={todos} />
    </>
  );
}
