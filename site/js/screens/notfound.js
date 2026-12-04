export function render(root) {
  const h1 = document.createElement("h1");
  h1.textContent = "This page does not exist";
  const p = document.createElement("p");
  const a = document.createElement("a");
  a.href = "#/";
  a.textContent = "Go to the home screen";
  p.append(a);
  root.append(h1, p);
}
