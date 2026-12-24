/**
 * The guide's list of pages is open beside the text, and closed above it on a narrow window, where it would push the text
 * away. It stays open while it holds the focus, which closing would lose.
 */
const menu = document.querySelector('.guide-menu');
const beside = matchMedia('(min-width: 56.25em)');

function openBeside() {
    menu.open = beside.matches || menu.contains(document.activeElement);
}

openBeside();
beside.addEventListener('change', openBeside);
