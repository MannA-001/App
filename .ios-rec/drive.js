// Hands over to drive.py and comes back when the sequence is over
const answer = http.get('http://localhost:8081/drive?seq=' + SEQ + (typeof OPTIONS === 'undefined' ? '' : '&' + OPTIONS)).body;
console.log(answer);
if (answer.indexOf('ok') !== 0) {
    throw new Error(answer);
}
