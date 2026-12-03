import { createHash } from 'node:crypto';
import { readFile, unlink, writeFile } from 'node:fs/promises';

const token = process.env.CONTRIBUTIONS_TOKEN;
const username = process.env.GITHUB_REPOSITORY_OWNER;
if (!token || !username) {
  throw new Error('CONTRIBUTIONS_TOKEN and GITHUB_REPOSITORY_OWNER are required');
}

const response = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    'User-Agent': 'profile-contribution-card',
  },
  body: JSON.stringify({
    query: `query ($username: String!) {
      user(login: $username) {
        contributionsCollection {
          contributionCalendar {
            totalContributions
            weeks { contributionDays { date contributionCount contributionLevel } }
          }
        }
      }
    }`,
    variables: { username },
  }),
});
if (!response.ok) {
  throw new Error(`GitHub API request failed: ${response.status} ${response.statusText}`);
}
const result = await response.json();
if (result.errors?.length) {
  throw new Error(`GitHub GraphQL error: ${result.errors.map(error => error.message).join('; ')}`);
}
const calendar = result.data?.user?.contributionsCollection?.contributionCalendar;
const total = calendar?.totalContributions;
if (!Number.isSafeInteger(total) || total < 0) {
  throw new Error('GitHub API returned an invalid contribution total');
}

const levels = {
  NONE: '#161b22',
  FIRST_QUARTILE: '#0e4429',
  SECOND_QUARTILE: '#006d32',
  THIRD_QUARTILE: '#26a641',
  FOURTH_QUARTILE: '#39d353',
};
if (!Array.isArray(calendar.weeks) || calendar.weeks.length === 0 || calendar.weeks.length > 54) {
  throw new Error('GitHub API returned invalid contribution weeks');
}
const days = calendar.weeks.flatMap(week => week.contributionDays);
if (days.length === 0 || days.some(day =>
  !/^\d{4}-\d{2}-\d{2}$/.test(day.date) ||
  !Number.isSafeInteger(day.contributionCount) || day.contributionCount < 0 ||
  !Object.hasOwn(levels, day.contributionLevel)
)) {
  throw new Error('GitHub API returned invalid contribution days');
}

let currentStreak = 0;
let longestStreak = 0;
let streak = 0;
for (const day of days) {
  streak = day.contributionCount > 0 ? streak + 1 : 0;
  longestStreak = Math.max(longestStreak, streak);
}
// A streak remains active through today if yesterday had contributions.
let index = days.length - 1;
if (days[index].contributionCount === 0) index--;
while (index >= 0 && days[index].contributionCount > 0) {
  currentStreak++;
  index--;
}

const cells = calendar.weeks.flatMap((week, column) => week.contributionDays.map(day => {
  const row = new Date(`${day.date}T00:00:00Z`).getUTCDay();
  return `  <rect x="${30 + column * 13}" y="${118 + row * 13}" width="10" height="10" rx="2" fill="${levels[day.contributionLevel]}"><title>${day.date}: ${day.contributionCount} contributions</title></rect>`;
})).join('\n');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="230" viewBox="0 0 760 230" role="img" aria-label="${total} GitHub contributions in the last year, current streak within the last year ${currentStreak} days, longest streak in the last year ${longestStreak} days">
  <rect width="760" height="230" rx="8" fill="#0d1117"/>
  <g text-anchor="middle" font-family="Arial, sans-serif">
    <text x="125" y="42" fill="#ffffff" font-size="28" font-weight="bold">${total}</text>
    <text x="125" y="65" fill="#00d4ff" font-size="13">Contributions in the last year</text>
    <text x="380" y="42" fill="#ffffff" font-size="28" font-weight="bold">${currentStreak}</text>
    <text x="380" y="65" fill="#00d4ff" font-size="13">Current streak in the last year</text>
    <text x="635" y="42" fill="#ffffff" font-size="28" font-weight="bold">${longestStreak}</text>
    <text x="635" y="65" fill="#00d4ff" font-size="13">Longest streak in the last year</text>
  </g>
  <text x="30" y="102" fill="#ffffff" font-family="Arial, sans-serif" font-size="13">Daily contributions in the last year</text>
${cells}
</svg>
`;
const readme = await readFile('README.md', 'utf8');
const cardPath = /\.\/profile\/contributions(?:-[0-9a-f]{12})?\.svg(?:\?v=[0-9a-f]+)?/;
const oldReference = readme.match(cardPath)?.[0];
if (!oldReference) {
  throw new Error('Contribution card reference not found in README.md');
}
const version = createHash('sha256').update(svg).digest('hex').slice(0, 12);
const newReference = `./profile/contributions-${version}.svg`;
await writeFile(newReference, svg);
await writeFile('README.md', readme.replace(cardPath, newReference));
const oldPath = oldReference.split('?')[0];
if (oldPath !== newReference) await unlink(oldPath);
console.log(`Updated contribution card: ${total} contributions, current streak ${currentStreak}, longest streak ${longestStreak}`);
