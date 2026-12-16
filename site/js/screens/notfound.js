import { T } from '../strings.js';
export function render(root) {
  const h1 = document.createElement("h1");
  h1.textContent = T.notfound_this_page_does_not;
  const p = document.createElement("p");
  const a = document.createElement("a");
  a.href = "#/";
  a.textContent = T.notfound_go_to_the_home;
  p.append(a);
  root.append(h1, p);
}
