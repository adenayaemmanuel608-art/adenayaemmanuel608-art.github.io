// Click any project image to view it full screen.
const lb = document.querySelector('.lightbox');
const lbImg = lb.querySelector('img');
const lbCap = lb.querySelector('p');
document.querySelectorAll('figure img').forEach(img => {
  img.addEventListener('click', () => {
    lbImg.src = img.src;
    lbImg.alt = img.alt;
    const cap = img.parentElement.querySelector('figcaption');
    lbCap.textContent = cap ? cap.textContent : '';
    lb.hidden = false;
  });
});
const close = () => { lb.hidden = true; lbImg.src = ''; };
lb.addEventListener('click', e => { if (e.target !== lbImg) close(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
document.getElementById('yr').textContent = new Date().getFullYear();
