# Votes: which version is shown

Anyone with an account can vote **for** or **against** each version of a sentence, on as many versions as
they like. Writing a version is already a vote for it. The **score** of a version is the sum of the votes
for it, less the votes against it. The version with the highest score is shown, and used in exercises. A
version below 0 is neither shown nor used, but it is kept, and later votes can bring it back.

A vote weighs more when its author has shown a higher level in that language, in exercises:

| Level | Weight of a vote |
|---|---|
| not settled yet | 1 |
| 120 | 1 |
| 300 | 4.6 |
| 412 | 9.7 |
| 500 | 16.8 |
| 800 | 99 |
| 1000 | 315 |

The formula is 10 to the power of (level / {{VOTES.scale}}), minus 1. Five things to know:

- **Your level counts once exercises have settled it**, which takes 15 to 60 of them for most people. Until then your votes weigh 1.
- **The weight is fixed when Leksis receives the vote.** Playing afterwards does not change the votes you
  already gave; to give one again with your present level, take it back first.
- **Leksis tells nobody else what your vote weighs, but scores are public.** Where you alone voted on a version, your
  level at that moment can be worked out from its score, even after you delete your Leksis data.
- **Votes never change anyone's level.** Only exercises do.
- **The texts that come with a corpus weigh 1**, like the vote of somebody whose level is not settled.

The owner of a corpus can choose a version. It then stays ahead of those that existed at that moment, unless
votes put it below 0.

The app's own texts work the same way, its English included.
