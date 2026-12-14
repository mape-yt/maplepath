const groups = require('../data/roadmaps/intake-reviews.json');
const reviews = new Map();
for (const group of groups) {
    for (const key of group.keys) {
        if (reviews.has(key)) throw Error('Duplicate intake review for ' + key);
        reviews.set(key, group);
    }
}

// A dated intake check is narrower than a full review of every document and step.
function intakeReview(key, now = Date.now()) {
    const group = reviews.get(key);
    if (!group) return null;
    const {checkedOn, url, windows} = group;
    let note = group.note;
    if (windows) {
        const next = windows.find(slot => now < Date.parse(slot.closes));
        if (!next) note = 'The published employer intake dates have passed. Check Yukon for a new schedule.';
        else if (now < Date.parse(next.opens)) note = 'Next scheduled employer intake is ' + next.dates + ' (Yukon time). Check the schedule before submitting.';
        else note = 'Scheduled employer intake runs ' + next.dates + ', closing at 4:30 p.m. Yukon time. Employers must submit an expression of interest and consent form.';
    }
    return {checkedOn, note, url};
}
module.exports = {intakeReview};
