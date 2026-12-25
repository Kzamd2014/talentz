import type { BundledTemplate } from "./types";

/**
 * A fuller employee survey with its own Engagement section, so results can
 * show which other sections move with it. Written for Talentz.
 * Licensed CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).
 * Not adapted from any proprietary survey.
 */
export const employeeSurvey: BundledTemplate = {
  key: "employee-survey",
  name: "Employee survey",
  description:
    "A 24-statement survey for the whole organization or a large team: how engaged people feel, and seven areas that may go with it. With 30 or more answers, the results show which areas move with engagement. Takes about eight minutes.",
  kind: "pulse",
  license: "CC BY 4.0, Talentz contributors",
  content: {
    competencies: [
      {
        name: "Engagement",
        description: "People put energy into their work and find it worth doing.",
        targetLevel: 4,
        items: [
          { text: "Most weeks, my work gives me energy." },
          { text: "The effort I put in here feels worth it." },
          { text: "Knowing what I know now, I would still take this job." },
        ],
        suggestions: [
          "Ask each team what gives them energy at work and what drains it, and act on one answer.",
          "Look at the areas that move with engagement and are below target, and talk about those first.",
        ],
      },
      {
        name: "Direction",
        description: "People know where the organization is going and why.",
        targetLevel: 4,
        items: [
          { text: "I can explain where this organization is heading in the next year." },
          { text: "Leaders here give the reasons behind big decisions." },
          { text: "I can see how my work connects to the organization's plans." },
        ],
        suggestions: ["Share the year's plan on one page and ask each team what it means for them.", "When a big decision is announced, say why, and what was ruled out."],
      },
      {
        name: "Everyday support",
        description: "People have the tools, information and help to do their work.",
        targetLevel: 4,
        items: [
          { text: "I have the tools and information my work needs." },
          { text: "When I get stuck, I know who can help." },
          { text: "Problems that slow our work down get fixed." },
        ],
        suggestions: ["Keep a short, visible list of what slows teams down and report back on it each month.", "Name a go-to person for each common question."],
      },
      {
        name: "Manager conversations",
        description: "People can talk openly with their manager and get useful feedback.",
        targetLevel: 4,
        items: [
          { text: "I can raise a difficult subject with my manager." },
          { text: "My manager's feedback helps me do better work." },
          { text: "My manager and I agree on what matters most in my role." },
        ],
        suggestions: ["Protect time for a regular one-to-one that isn't about task updates.", "Give managers three open questions to start better conversations."],
      },
      {
        name: "Growth",
        description: "People are learning and can see what could come next.",
        targetLevel: 3.5,
        items: [
          { text: "I have learned something useful in my work in the last three months." },
          { text: "I get the chance to try work that stretches me." },
          { text: "I know what I could work toward here." },
        ],
        suggestions: ["Offer each person one stretch task this quarter, with someone to back them up.", "Write down the usual next steps for each role and talk them through."],
      },
      {
        name: "Appreciation",
        description: "Good work is noticed and the credit is shared fairly.",
        targetLevel: 3.5,
        items: [
          { text: "Someone notices when I do a good job." },
          { text: "Credit goes to the people who did the work." },
          { text: "Thanks here feels genuine." },
        ],
        suggestions: ["Start team meetings with one specific thank-you.", "When you pass on praise from outside, name everyone who did the work."],
      },
      {
        name: "Workload",
        description: "The pace is one people can keep up.",
        targetLevel: 3.5,
        items: [
          { text: "I can get my work done without regularly working extra hours." },
          { text: "When new work comes in, something else is moved or dropped." },
          { text: "I can switch off when I am not working." },
        ],
        suggestions: ["Review the team's work once a month and choose something to stop.", "Agree when messages can wait until the next working day."],
      },
      {
        name: "Belonging",
        description: "People feel included and can be themselves.",
        targetLevel: 4,
        items: [
          { text: "I can be myself with the people I work with." },
          { text: "People here listen to views that differ from their own." },
          { text: "I feel included in things that affect my work." },
        ],
        suggestions: ["In meetings, ask for the views of people who haven't spoken yet.", "Check who is missing before a decision that affects them is made."],
      },
    ],
    commentQuestions: ["What is one change that would make working here better?", "What should we make sure we keep?"],
  },
};
