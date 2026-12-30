// Small non-3D page behaviour: nav hidden over the hero, nav background on scroll, demo cart counter.
const nav = document.querySelector(".nav");
const hero = document.getElementById("hero");
const onScroll = () => {
  nav.classList.toggle("scrolled", window.scrollY > 40);
  document.body.classList.toggle("past-hero", hero.getBoundingClientRect().bottom < 80);
};
window.addEventListener("scroll", onScroll, { passive: true });
onScroll();

const count = document.querySelector(".cart-count");
document.querySelectorAll(".add").forEach((b) =>
  b.addEventListener("click", () => {
    count.textContent = String(Number(count.textContent) + 1);
    b.textContent = "Added";
    setTimeout(() => (b.textContent = "Add"), 1200);
  })
);
