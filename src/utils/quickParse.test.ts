import { addDays, todayISO } from './date';
import { parseQuickTask } from './quickParse';

/** Local Date for an ISO day, for weekday assertions. */
function dow(iso: string): number {
  return new Date(`${iso}T00:00:00`).getDay();
}

describe('parseQuickTask', () => {
  it('leaves a plain title untouched', () => {
    const r = parseQuickTask('Write the quarterly report');
    expect(r.title).toBe('Write the quarterly report');
    expect(r.dueDate).toBeUndefined();
    expect(r.dueTime).toBeUndefined();
    expect(r.priority).toBeUndefined();
    expect(r.recurrence).toBeUndefined();
  });

  describe('dates', () => {
    it('parses tomorrow', () => {
      const r = parseQuickTask('Buy milk tomorrow');
      expect(r.title).toBe('Buy milk');
      expect(r.dueDate).toBe(addDays(todayISO(), 1));
    });

    it('parses today and tonight', () => {
      expect(parseQuickTask('call today').dueDate).toBe(todayISO());
      expect(parseQuickTask('call tonight').dueDate).toBe(todayISO());
    });

    it('parses "day after tomorrow"', () => {
      const r = parseQuickTask('vet day after tomorrow');
      expect(r.title).toBe('vet');
      expect(r.dueDate).toBe(addDays(todayISO(), 2));
    });

    it('parses relative "in N days/weeks"', () => {
      expect(parseQuickTask('renew in 3 days').dueDate).toBe(addDays(todayISO(), 3));
      expect(parseQuickTask('renew in 2 weeks').dueDate).toBe(addDays(todayISO(), 14));
    });

    it('parses "next week"', () => {
      expect(parseQuickTask('plan next week').dueDate).toBe(addDays(todayISO(), 7));
    });

    it('parses a weekday to the next future occurrence', () => {
      const r = parseQuickTask('standup friday');
      expect(r.title).toBe('standup');
      expect(dow(r.dueDate!)).toBe(5);
      // Strictly in the future, at most a week out.
      expect(r.dueDate! > todayISO()).toBe(true);
      expect(r.dueDate! <= addDays(todayISO(), 7)).toBe(true);
    });

    it('parses "month day" and "day month"', () => {
      const a = parseQuickTask('pay rent aug 3');
      expect(a.title).toBe('pay rent');
      expect(new Date(`${a.dueDate}T00:00:00`).getMonth()).toBe(7);
      expect(new Date(`${a.dueDate}T00:00:00`).getDate()).toBe(3);

      const b = parseQuickTask('pay rent 3 august');
      expect(new Date(`${b.dueDate}T00:00:00`).getMonth()).toBe(7);
      expect(new Date(`${b.dueDate}T00:00:00`).getDate()).toBe(3);
    });
  });

  describe('times', () => {
    it('parses am/pm with and without minutes', () => {
      expect(parseQuickTask('gym 6pm').dueTime).toBe('18:00');
      expect(parseQuickTask('call 9am').dueTime).toBe('09:00');
      expect(parseQuickTask('review 5:30pm').dueTime).toBe('17:30');
    });

    it('parses 24h and keywords', () => {
      expect(parseQuickTask('sync 17:00').dueTime).toBe('17:00');
      expect(parseQuickTask('lunch noon').dueTime).toBe('12:00');
      expect(parseQuickTask('sleep midnight').dueTime).toBe('00:00');
    });

    it('parses date and time together', () => {
      const r = parseQuickTask('email Sam tomorrow 9am');
      expect(r.title).toBe('email Sam');
      expect(r.dueDate).toBe(addDays(todayISO(), 1));
      expect(r.dueTime).toBe('09:00');
    });

    it('parses qualified day parts', () => {
      expect(parseQuickTask('walk in the morning').dueTime).toBe('morning');
      expect(parseQuickTask('deep work this afternoon').dueTime).toBe('afternoon');
      expect(parseQuickTask('read in the evening').dueTime).toBe('evening');
    });

    it('sets today when "this/today" qualifies a day part', () => {
      const r = parseQuickTask('meditate this morning');
      expect(r.dueTime).toBe('morning');
      expect(r.dueDate).toBe(todayISO());
    });

    it('sets tomorrow with a "tomorrow <day part>"', () => {
      const r = parseQuickTask('gym tomorrow evening');
      expect(r.title).toBe('gym');
      expect(r.dueTime).toBe('evening');
      expect(r.dueDate).toBe(addDays(todayISO(), 1));
    });

    it('consumes a bare day part only after a date', () => {
      const r = parseQuickTask('standup friday morning');
      expect(r.title).toBe('standup');
      expect(r.dueTime).toBe('morning');
      expect(r.dueDate).toBeDefined();
    });

    it('keeps day-part nouns in the title when there is no date', () => {
      const r = parseQuickTask('buy a morning paper');
      expect(r.title).toBe('buy a morning paper');
      expect(r.dueTime).toBeUndefined();
    });

    it('does not eat bare numbers from the title', () => {
      const r = parseQuickTask('buy 5 apples');
      expect(r.title).toBe('buy 5 apples');
      expect(r.dueTime).toBeUndefined();
      expect(r.dueDate).toBeUndefined();
    });
  });

  describe('priority', () => {
    it('parses ! forms', () => {
      expect(parseQuickTask('fix bug !high').priority).toBe('high');
      expect(parseQuickTask('fix bug !med').priority).toBe('medium');
      expect(parseQuickTask('fix bug !low').priority).toBe('low');
      expect(parseQuickTask('fix bug !urgent').priority).toBe('high');
    });

    it('parses p1–p3 forms', () => {
      expect(parseQuickTask('ship p1').priority).toBe('high');
      expect(parseQuickTask('ship p2').priority).toBe('medium');
      expect(parseQuickTask('ship p3').priority).toBe('low');
    });

    it('strips the token from the title', () => {
      expect(parseQuickTask('fix bug !high').title).toBe('fix bug');
    });
  });

  describe('category', () => {
    it('matches a known category by id and strips it', () => {
      const r = parseQuickTask('#work Review the PR');
      expect(r.category).toBe('work');
      expect(r.title).toBe('Review the PR');
    });

    it('matches by label case-insensitively', () => {
      expect(parseQuickTask('groceries #Health').category).toBe('health');
    });

    it('turns a non-category hashtag into a tag and strips it from the title', () => {
      const r = parseQuickTask('note #q3');
      expect(r.category).toBeUndefined();
      expect(r.tags).toEqual(['q3']);
      expect(r.title).toBe('note');
    });

    it('takes the first category match as category and the rest as tags', () => {
      const r = parseQuickTask('review #work #urgent #q3');
      expect(r.category).toBe('work');
      expect(r.tags).toEqual(['urgent', 'q3']);
      expect(r.title).toBe('review');
    });

    it('matches custom categories passed in', () => {
      const r = parseQuickTask('deploy #ops', [{ id: 'ops', label: 'Ops' }]);
      expect(r.category).toBe('ops');
    });
  });

  describe('recurrence', () => {
    it('parses the fixed cadences', () => {
      expect(parseQuickTask('water plants every day').recurrence).toBe('daily');
      expect(parseQuickTask('standup every weekday').recurrence).toBe('weekdays');
      expect(parseQuickTask('review every 2 weeks').recurrence).toBe('biweekly');
      expect(parseQuickTask('rent every month').recurrence).toBe('monthly');
      expect(parseQuickTask('report every week').recurrence).toBe('weekly');
    });

    it('does not treat adjective cadences as recurrence', () => {
      expect(parseQuickTask('Write the quarterly report').recurrence).toBeUndefined();
      expect(parseQuickTask('Send the weekly report').recurrence).toBeUndefined();
      expect(parseQuickTask('Pay the monthly fee').recurrence).toBeUndefined();
    });

    it('parses "every <weekday>" as a custom rule starting on that day', () => {
      const r = parseQuickTask('gym every monday');
      expect(r.title).toBe('gym');
      expect(r.recurrence).toBe('custom');
      expect(r.recurrenceDays).toEqual([1]);
      expect(dow(r.dueDate!)).toBe(1);
    });
  });

  describe('estimate', () => {
    it('parses minutes and hours', () => {
      expect(parseQuickTask('email 30m').estimateMinutes).toBe(30);
      expect(parseQuickTask('deep work 2h').estimateMinutes).toBe(120);
      expect(parseQuickTask('review 45 min').estimateMinutes).toBe(45);
      expect(parseQuickTask('gym 1 hour').estimateMinutes).toBe(60);
    });

    it('sums an hours-and-minutes estimate', () => {
      expect(parseQuickTask('write report 1h 30m').estimateMinutes).toBe(90);
    });

    it('strips the estimate from the title but leaves a time of day intact', () => {
      const r = parseQuickTask('meeting 1h at 2pm');
      expect(r.title).toBe('meeting');
      expect(r.estimateMinutes).toBe(60);
      expect(r.dueTime).toBe('14:00');
    });

    it('does not treat a clock time as an estimate', () => {
      expect(parseQuickTask('call 9am').estimateMinutes).toBeUndefined();
      expect(parseQuickTask('sync 5pm').estimateMinutes).toBeUndefined();
    });
  });

  it('parses a fully-loaded line', () => {
    const r = parseQuickTask('email Sam tomorrow 9am #work !high');
    expect(r.title).toBe('email Sam');
    expect(r.dueDate).toBe(addDays(todayISO(), 1));
    expect(r.dueTime).toBe('09:00');
    expect(r.category).toBe('work');
    expect(r.priority).toBe('high');
  });

  it('falls back to the raw input when parsing consumes the whole line', () => {
    const r = parseQuickTask('tomorrow');
    expect(r.title).toBe('tomorrow');
  });

  describe('words that only look like dates', () => {
    // Every one of these used to become a due date, and lose the word to it.
    it.each([
      'submit monthly report',
      'call friend',
      'fix fridge door',
      'buy wedding gift',
      'pay money back',
      'check monitor',
      'buy sunscreen',
      'thumbnail sketches',
      'satisfy the auditors',
      'feed the monkey',
      'order fries',
      'marketing 5 ideas',
      'sat down with Sam',
      'sun cream for the trip',
      'tuesdays club',
    ])('leaves "%s" alone', (line) => {
      const r = parseQuickTask(line);
      expect(r.title).toBe(line);
      expect(r.dueDate).toBeUndefined();
    });

    it('still reads a day written in full or after "on", "by", "next"', () => {
      expect(dow(parseQuickTask('brunch saturday').dueDate!)).toBe(6);
      expect(dow(parseQuickTask('brunch on sat').dueDate!)).toBe(6);
      expect(dow(parseQuickTask('swim next sun').dueDate!)).toBe(0);
      expect(dow(parseQuickTask('standup thurs').dueDate!)).toBe(4);
    });

    it('takes "on" or "by" with the date it belongs to', () => {
      const bins = parseQuickTask('put the bins out on thursday');
      expect(bins.title).toBe('put the bins out');
      expect(dow(bins.dueDate!)).toBe(4);
      expect(parseQuickTask('finish report by tomorrow').title).toBe('finish report');
      expect(parseQuickTask('pay rent on aug 3').title).toBe('pay rent');
    });
  });

  describe('repeats', () => {
    it('reads "every 2 weeks on Thursday", leaving the title whole', () => {
      const r = parseQuickTask('bins every 2 weeks on Thursday');
      expect(r.title).toBe('bins');
      expect(r.recurrence).toBe('biweekly');
      expect(dow(r.dueDate!)).toBe(4);
    });

    it('reads "every other tue" as every two weeks on Tuesday', () => {
      const r = parseQuickTask('water plants every other tue');
      expect(r.title).toBe('water plants');
      expect(r.recurrence).toBe('biweekly');
      expect(dow(r.dueDate!)).toBe(2);
    });

    it('reads a list of days', () => {
      const r = parseQuickTask('gym every mon, wed and fri');
      expect(r.title).toBe('gym');
      expect(r.recurrence).toBe('custom');
      expect(r.recurrenceDays).toEqual([1, 3, 5]);
      expect([1, 3, 5]).toContain(dow(r.dueDate!));
      // The soonest of them.
      const soonest = [1, 3, 5]
        .map(
          (d) =>
            parseQuickTask(
              `x ${['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][d]}`,
            ).dueDate!,
        )
        .sort()[0];
      expect(r.dueDate).toBe(soonest);
    });

    it('reads a repeat only a rule can say, rather than leaving it in the title', () => {
      // A preset couldn't hold "every 3 days" (0067): it stayed in the title.
      const r = parseQuickTask('stretch every 3 days');
      expect(r.title).toBe('stretch');
      expect(r.recurrenceRule).toMatchObject({ freq: 'day', every: 3 });
      expect(r.dueDate).toBe(todayISO());
    });
  });

  describe('parts of the day', () => {
    it('reads "@evening" anywhere, with or without a date', () => {
      const r = parseQuickTask('call mum @evening');
      expect(r.title).toBe('call mum');
      expect(r.dueTime).toBe('evening');
      expect(r.dueDate).toBeUndefined();
    });

    it('reads "tonight" as this evening', () => {
      const r = parseQuickTask('call mom tonight');
      expect(r.dueDate).toBe(todayISO());
      expect(r.dueTime).toBe('evening');
    });
  });

  describe('what each reading consumed, and turning one off', () => {
    const line = 'email Sam tomorrow 9am #work #q4 !high 30m';

    it('says which words each reading took', () => {
      expect(parseQuickTask(line).matched).toEqual({
        priority: '!high',
        category: '#work',
        tags: '#q4',
        estimate: '30m',
        time: '9am',
        date: 'tomorrow',
      });
    });

    it('puts a reading’s words back in the title when it is turned off', () => {
      const noDate = parseQuickTask(line, undefined, new Set(['date']));
      expect(noDate.dueDate).toBeUndefined();
      expect(noDate.title).toBe('email Sam tomorrow');
      expect(noDate.dueTime).toBe('09:00');

      const noCategory = parseQuickTask(line, undefined, new Set(['category']));
      expect(noCategory.category).toBeUndefined();
      expect(noCategory.title).toBe('email Sam #work');
      expect(noCategory.tags).toEqual(['q4']);
    });
  });

  describe('what is left of the title', () => {
    it.each([
      ['Dentist, 10am', 'Dentist'],
      ['Dentist, tomorrow, 9am', 'Dentist'],
      ['Dentist - friday', 'Dentist'],
      ['Dentist tomorrow, bring the card', 'Dentist, bring the card'],
      ['Tomorrow, call Sam', 'call Sam'],
    ])('drops the commas and dashes around a date: %s', (typed, title) => {
      expect(parseQuickTask(typed).title).toBe(title);
    });

    it.each([
      "Read Friday's paper",
      'Plan tomorrow’s lunch',
      'gym mon-fri',
      'Friday-night dinner',
      'Block 9am-10am',
      'Block 9:00-10:00',
      'Milk, eggs, bread',
    ])('leaves a day or an hour that is part of a longer word: %s', (typed) => {
      expect(parseQuickTask(typed)).toEqual({ title: typed, matched: {} });
    });

    it('still finds the date beside one', () => {
      const parsed = parseQuickTask("Read Friday's paper on Monday");
      expect(parsed.title).toBe("Read Friday's paper");
      expect(parsed.matched.date).toBe('on Monday');
    });
  });
});
