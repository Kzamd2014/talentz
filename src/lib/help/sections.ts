/** The groups of guides on the Help page, in the order they are shown. */
export const HELP_SECTIONS = [
  { id: "start", title: "Get started", text: "New to Talentz? Begin here." },
  { id: "surveys", title: "Surveys", text: "Ask a team, read what comes back and agree what to do." },
  { id: "change", title: "Change projects", text: "Prepare people for a change and see whether it takes hold." },
  { id: "talent", title: "360s, talent reviews and succession", text: "Feedback on one person, and planning for key roles." },
  { id: "people", title: "People and development plans", text: "Your people list, teams and each person's plan." },
  { id: "impact", title: "Answers and impact", text: "Questions about your results, and what changed over time." },
  { id: "managers", title: "For managers", text: "What you see about your own teams." },
  { id: "respondents", title: "For people answering", text: "You were sent a link or given a card." },
  { id: "owners", title: "For organization owners", text: "Colleagues, privacy, connections and settings." },
] as const;

export type HelpSectionId = (typeof HELP_SECTIONS)[number]["id"];
