import type { Item, Reply } from './session';

// Target common gaps in the English FDE screen with observable evidence.
// These narrow checks also supply a drill when a provider is unavailable.
// Never convert missing evidence into an assertion about the candidate.
export function fdeDrill(item: Item, answer: string): Reply | undefined {
  if (item.followUp) return;
  const sentences = answer.split(/(?<=[.!?])\s+|\n+/);
  const find = (pattern: RegExp) => sentences.find((line) => line.length <= 160 && pattern.test(line));
  const team = find(/\b(we|our team)\b/i);
  if (team && ['Introduction', 'Discovery'].includes(item.topic) && !/\b(I|my)\b/i.test(answer)) {
    return {
      feedback: {
        quote: team,
        focus: 'ownership',
        observation: 'You describe a team effort. Your own responsibility is still hard to identify.',
        change: 'Keep the team result, then name one decision you made and the constraint that shaped it.',
        rewrite: '',
      },
      probe: 'Which part of that work were you personally responsible for?',
    };
  }
  if (item.topic === 'Introduction') {
    const boundary = find(
      /\b(did not|didn’t|didn't|never|could not|haven't|no)\b.*\b(online|production|impact|live|savings|user study)\b/i,
    );
    if (boundary) {
      return {
        feedback: {
          quote: boundary,
          focus: 'evidence',
          observation: 'You draw a useful boundary around the result. Keep it when you describe the impact.',
          change:
            'Lead with the user problem, give the strongest check you actually ran, then name the outcome you would measure in deployment.',
          rewrite: '',
        },
        probe: 'Which user outcome would you measure first to test whether your solution helped?',
      };
    }
  }
  if (item.topic === 'Discovery') {
    const observed = find(/\b(I|we) (watched|observed|shadowed|interviewed|sat with)\b/i);
    if (
      observed &&
      /\b(instead|changed|replaced|switched|narrowed)\b/i.test(answer) &&
      !/\b(validated|tested|confirmed|measured|pilot)\b/i.test(answer)
    ) {
      return {
        feedback: {
          quote: observed,
          focus: 'evidence',
          observation: 'You explain how direct observation changed the proposed solution.',
          change:
            'Close the story with how you checked the new scope with the user. If that check is pending, describe it as a next step.',
          rewrite: '',
        },
        probe: 'How would you verify that the revised scope addressed the user’s biggest problem?',
      };
    }
  }
  if (item.topic === 'Tool choice') {
    const access = find(/\b(permission|permissions|access.controlled|authoriz\w+)\b/i);
    if (
      access &&
      /\b(api|sql|database|lookup)\b/i.test(answer) &&
      !/\b(denied|deny|unauthorized|forbidden|reject)\b/i.test(answer)
    ) {
      return {
        feedback: {
          quote: access,
          focus: 'depth',
          observation:
            'You mention access control alongside a structured lookup. A concrete denial case would make the design easier to assess.',
          change:
            'Walk through an order the requester cannot access. Say where the permission check runs and what the assistant can safely return.',
          rewrite: '',
        },
        probe: 'What should the assistant do if a valid order ID belongs to another customer?',
      };
    }
  }
}
