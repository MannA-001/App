// Hands over to drive.py and comes back when the sequence is over
http.get('http://localhost:8081/drive?seq=' + SEQ + (typeof OPTIONS === 'undefined' ? '' : '&' + OPTIONS));
let answer = 'running';
for (let i = 0; i < 20 && answer === 'running'; i++) {
    answer = http.get('http://localhost:8081/drive-wait').body;
}
console.log(answer);
if (answer.indexOf('ok') !== 0) {
    throw new Error(answer);
}
