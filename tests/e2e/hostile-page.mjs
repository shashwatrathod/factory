// Part of hostile-page.html: shows that a local module script runs inside the seal.
window.moduleLoaded = true;
const li = document.createElement('li');
li.textContent = 'module script: loaded';
document.getElementById('loads').append(li);
