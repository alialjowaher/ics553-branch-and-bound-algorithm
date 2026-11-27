# Branch and Bound Lab

An interactive, step-by-step lab for the branch-and-bound algorithm for the traveling
salesman problem, following Alsuwaiyel, *Algorithms: Design Techniques and Analysis*, Section 12.5.

## Files

| File | What it does |
|---|---|
| `index.html` | Page structure |
| `styles.css` | All styling and animations (light and dark mode) |
| `engine.js` | The algorithm: matrix reduction, branching, sub-tour blocking, bounds, LC/FIFO/LIFO search |
| `app.js` | The interface: step player, matrix, search tree, live nodes, city graph, strategies demo, quiz |

No build step, no libraries and no internet connection needed.

## Hosting

Upload the four files (keep them in the same folder) to any static web host, for example:

- **GitHub Pages:** put the files in a repository, then Settings → Pages → deploy from the main branch.
- **Netlify Drop:** drag the folder onto app.netlify.com/drop.
- **University or course web space:** copy the folder to your public HTML directory.

You can also open `index.html` directly from disk for an offline demo.

## Direct links to sections

- `index.html` (or `#tsp`): traveling salesman lab
- `index.html#strategies`: FIFO, LIFO and least-cost comparison
- `index.html#quiz`: self-check questions

## Controls

- **← / →** step backwards and forwards, **Space** plays or pauses, **Home / End** jump to the start or end.
- Click any node in the search tree to see its reduced matrix.
- **Instance:** the book's example, a random 4–6 city matrix, or your own matrix.
- **Split rule:** *Book's choices* reproduces Figure 12.6 exactly. *Max penalty* always splits on the
  zero with the largest penalty, which finds the same optimum with fewer nodes (Exercise 12.16).
- **Search:** least cost (min-heap, as in the book), FIFO (queue) or LIFO (stack).

## Note on bounds

The lab always reduces every row *and* column. For two nodes, the book reduces only a row, so the
book shows D = 75 and H = 77, while the lab shows the tighter bounds D = 86 and H = 81. Both are valid
lower bounds and the optimal tour (1 → 3 → 5 → 4 → 2 → 1, cost 67) is the same. The lab explains this
when those nodes appear.

## Changing the book example

The default matrix is `BOOK` in `engine.js`. The book's split edges are in `BOOK_SCRIPT`
(0-based city indices, keyed by the include/exclude decisions on the path from the root).
