// Shared by the Today dashboard and the desktop reminder scheduler.
const DailySayings = (() => {
  const sayings = [
    ['Drop by drop, water wears away stone.', 'Ovid'],
    ['Slow and steady, you travel safely and far.', 'Italian proverb'],
    ['Whoever strives finds, and whoever sows reaps.', 'Arabic proverb'],
    ['A journey of a thousand miles begins with a single step.', 'Chinese proverb'],
    ['What’s past is past. What matters is what you do today.', 'Egyptian saying'],
    ['Every expert was once a beginner.', 'Saying'],
    ['Done is better than perfect.', 'Motto'],
    ['Patience is the key to relief.', 'Arabic proverb'],
    ['Consistency beats talent when talent is inconsistent.', 'Saying'],
    ['Mathematics is not a spectator sport.', 'Attributed to George Pólya'],
    ['Genius is one percent inspiration and ninety-nine percent perspiration.', 'Attributed to Thomas Edison'],
    ['Don’t count the days. Make the days count.', 'Attributed to Muhammad Ali'],
    ['Those who adapt best to change survive, even if they aren’t the strongest.', 'Saying inspired by Darwin'],
    ['The best time to plant a tree was twenty years ago. The second best time is now.', 'Proverb'],
  ];
  const withVerses = sayings.concat([
    ['With hardship comes ease.', 'Qur’an 94:5'],
    ['And say, “My Lord, increase me in knowledge.”', 'Qur’an 20:114'],
    ['A person has only what they strive for.', 'Qur’an 53:39'],
    ['Allah does not burden any soul beyond its capacity.', 'Qur’an 2:286'],
  ]);
  function current(now, includeVerses) {
    const hour = now.getHours(), morning = hour >= 6 && hour < 17;
    // Number local calendar days independently of their length on clock-change weekends.
    const day = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() - (hour < 6 ? 1 : 0)) / 86400000;
    const slot = 2 * day + (morning ? 0 : 1);
    const pool = includeVerses ? withVerses : sayings;
    const [text, source] = pool[((slot % pool.length) + pool.length) % pool.length];
    const next = new Date(now);
    if (hour >= 17) next.setDate(next.getDate() + 1);
    next.setHours(morning ? 17 : 6, 0, 0, 0);
    return { slot, name: morning ? 'Saying of the day' : 'Evening reflection', text, source, until: next.getTime() };
  }
  function reminderDue(now) {
    const minutes = now.getHours() * 60 + now.getMinutes();
    return (minutes >= 510 && minutes < 780) || (minutes >= 1140 && minutes < 1380);
  }
  return { current, reminderDue };
})();
if (typeof module !== 'undefined') module.exports = DailySayings;
