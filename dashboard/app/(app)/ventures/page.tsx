import { Board, NewProject, PageHead } from "@/components/ui";
import { loadPrivacy } from "@/lib/privacy";
import { getClients, getProjects, getTodos } from "@/lib/data";
import { STAGES } from "@/lib/types";

export default async function Ventures() {
  await loadPrivacy();
  const [projects, clients, todos] = await Promise.all([getProjects(), getClients(), getTodos()]);
  return (
    <>
      <PageHead section="ventures" title="Ventures" sub="Ventures, from the first idea through build, test and launch.">
        <NewProject kind="venture" clients={clients} />
      </PageHead>
      <Board kind="venture" stages={STAGES.venture} projects={projects} clients={clients} todos={todos} />
    </>
  );
}
