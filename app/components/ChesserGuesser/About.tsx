export default function About() {
  return (
    <section className="article">
      <article className="article-card">
        <header className="article-header">
          <h1 className="article-title">About Chesser Guesser</h1>
        </header>
        <div className="prose">
          <section className="subarticle prose">
            <h3 className="subarticle-title">Overview</h3>
            <div className="overflow-hidden bg-white break-words">
              <p>
                Inspired by GeoGuessr. Estimate the computer&apos;s evaluation of a chess position as closely as you
                can.
              </p>
              <p className="mt-2">
                <strong>Endless:</strong> Random positions, one after another. Your streak grows each time you pick the
                side with the advantage.
              </p>
              <p className="mt-2">
                <strong>Ranked:</strong> Everyone gets the same 4 puzzles each day. The lowest total leads the daily
                leaderboard.
              </p>
            </div>
          </section>
          <section className="subarticle prose">
            <h3 className="subarticle-title">The Analysis</h3>
            <div className="overflow-hidden bg-white break-words">
              <p>
                The game integrates with the{' '}
                <a href="https://lichess.org/@/lichess/blog/thousands-of-stockfish-analysers/WN-gLzAA">
                  Lichess Cloud Analysis
                </a>{' '}
                to fetch position evaluations at scale, giving access to all the positions and their evaluations without
                me having to do any work. Having this resource made the tough part of this project incredibly easy.
              </p>

              <p>
                Chesser Guesser uses Python connected to several Amazon DynamoDB instances for data storage. Lichess
                gives us a huge number of analyzed positions – we get to parse those down and only insert the
                interesting ones for our game. The criteria used was:{' '}
              </p>
              <p className="pl-8">
                - The evaluation is not above 400 centipawns (a centipawn is a unit of advantage, with 100 ~= 1
                pawn&apos;s advantage) in either direction or between -50 and 50 centipawns
              </p>
              <p className="pl-8">- The same number of entries must be given for both the black and white side</p>
              <p className="pl-8">
                - There are less than 5 pawns on any rank, to remove most analysis being on openings
              </p>
              <p>
                A total of 400 evaluations were added, although thousands meet the criteria and there are over a million
                with saved analysis
              </p>
            </div>
          </section>
          <section className="subarticle prose">
            <h3 className="subarticle-title">The UI</h3>
            <div className="overflow-hidden bg-white break-words">
              <p>
                For the chess board I used the open source{' '}
                <a href="https://github.com/lichess-org/chessground/tree/master">Chessground</a>. I&apos;ve used it
                before and gotta say, its the best. Again, thank you to Lichess for providing these resources!{' '}
              </p>
              <p>
                Sliders and such were able to be reused from another, now defunct project. I made a few improvements to
                help with it on mobile (75+% of users are mobile users) which is always great.
              </p>
            </div>
          </section>
          <section className="subarticle prose">
            <h3 className="subarticle-title">Reception</h3>
            <div className="overflow-hidden bg-white break-words">
              <p>
                This was released on the afternoon of March 17th 2024. It did really well on /r/chess, getting 40+k
                views, 50+ comments and a 95+% upvote rate. This spurred me to rush to implement Google Analytics where
                I could see the global engagement. Over one thousand people have since played, including a few titled
                players.
              </p>
              <p>
                Overall I would consider this experiment a success, hosting a lot of traffic and some fun conversations.
              </p>
            </div>
          </section>
        </div>
      </article>
    </section>
  );
}
