// Import a Lichess study: every chapter's PGN, from the browser (lichess.org is
// in the site's connect-src).

/** The study id from a study URL (any chapter of it) or a bare 8-character id. */
export function parseStudyId(input: string): string | null {
  const text = input.trim();
  const url = /lichess\.org\/study\/([A-Za-z0-9]{8})(?:[/?#]|$)/.exec(text);
  if (url) return url[1];
  return /^[A-Za-z0-9]{8}$/.test(text) ? text : null;
}

/** "Study: Chapter" is how Lichess names each chapter's Event; the part before the colon names the study. */
export function studyName(event: string | undefined, id: string): string {
  const name = event?.split(':')[0].trim();
  return name || `Lichess study ${id}`;
}

export async function fetchStudyPgn(id: string, fetcher: typeof fetch = fetch): Promise<string> {
  let res: Response;
  try {
    res = await fetcher(`https://lichess.org/api/study/${id}.pgn`, { headers: { Accept: 'application/x-chess-pgn' } });
  } catch {
    throw new Error('Couldn’t reach Lichess.');
  }
  if (res.status === 404 || res.status === 403) throw new Error('Study not found, or it isn’t public.');
  if (!res.ok) throw new Error(`Lichess returned an error (${res.status}).`);
  return res.text();
}
