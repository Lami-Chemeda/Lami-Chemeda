import { writeFile } from 'node:fs/promises';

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
          contributionCalendar { totalContributions }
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
const total = result.data?.user?.contributionsCollection?.contributionCalendar?.totalContributions;
if (!Number.isSafeInteger(total) || total < 0) {
  throw new Error('GitHub API returned an invalid contribution total');
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="120" viewBox="0 0 300 120" role="img" aria-label="${total} GitHub contributions in the last year">
  <rect width="300" height="120" rx="8" fill="#0d1117"/>
  <text x="150" y="52" text-anchor="middle" fill="#ffffff" font-family="Arial, sans-serif" font-size="32" font-weight="bold">${total}</text>
  <text x="150" y="82" text-anchor="middle" fill="#00d4ff" font-family="Arial, sans-serif" font-size="14">Contributions in the last year</text>
</svg>
`;
await writeFile('profile/contributions.svg', svg);
console.log(`Updated contribution card: ${total}`);
