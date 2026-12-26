# Relay Works

**[Play in the browser](https://relay-works.floitsch.workers.dev/)**

Build conveyor circuits that sort and rewrite robot tapes. Play through the 31-level **Campaign** (from *Robotoast!* to *Metatron!*), practice the basics in the **Workshop**, or tackle generated and daily contracts.

## Run locally

Run `npm start` from this directory and open http://127.0.0.1:8000. This starts Python's static file server. There are no packages to install. Run `npm test` with Node.js to check the simulator and the puzzle catalogs.

## Play

- Click or drag across the board to place a part. Use **Select**, Shift-click, or the arrow keys while the board has focus to select an existing tile. **R** rotates that tile. **Shift+R** rotates the next part before placement. Right-click a cell to erase it.
- Tape colors are **B** (blue), **R** (red), **G** (green), and **Y** (yellow).
- Belts and writers move the robot forward. Writers append a symbol to the end of the tape.
- Readers remove the leftmost matching symbol. Relative to the direction a B/R reader faces, **B** goes left, **R** goes right, and an empty or unmatched tape goes straight without removing a symbol. **Mirror tile** or **F** swaps the two color exits on a placed reader. **Mirror next** or **Shift+F** swaps them for the next reader you place.
- The outlet accepts a robot. In **ACCEPT** puzzles, any tape reaching the outlet is accepted. In **OUTPUT** puzzles, the delivered tape must match the required output (binary arithmetic levels compare by numeric value, with blue as `1` and red as `0`). A route into a gap or off the board rejects the robot. A route that loops fails the test.
- **Run tests** animates the selected sample, then checks the circuit against the puzzle's test inputs. **Step** advances one move at a time.
- **Copy board** exports a text grid with the objective, selected test and current run state. Paste it into a message to discuss a circuit. If clipboard access is unavailable, the game opens a selectable text box.

## Campaign, Workshop & Challenges

- **Campaign** offers 31 progressive puzzles moving from basic belt routing and finite-state acceptors to binary arithmetic and two-operand Turing computations (*Seraphim!*, *Ophanim!*, *Metatron!*), all solvable with strictly planar conveyor circuits.
- **Workshop** provides four horizontal introductory exercises.
- **Challenges** generates seeded contracts across Easy, Standard, and Expert tiers alongside four authored contracts (*Framed signal*, *Mod-three receipt*, *Pair checksum*, *Tag audit*).
- **Daily challenge** selects the same UTC-dated contract for every player, with an elapsed-time display that freezes on the first solve.

## Deployment

Every push to `main` runs `npm test` and deploys to Cloudflare Workers (`https://relay-works.floitsch.workers.dev`) via `.github/workflows/cloudflare.yml`.

Set the GitHub repository secret `CLOUDFLARE_API_TOKEN` to a Cloudflare API token scoped to the account with **Workers Scripts Edit**, **D1 Edit**, and **Account Settings Read** permissions (ready for adding a Worker API and D1 database for high scores). To deploy manually from a local checkout after `npx wrangler login`, run `npm run deploy`.

## License

The code is available under the [BSD Zero Clause License](LICENSE).
