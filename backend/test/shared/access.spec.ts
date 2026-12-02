import { DEFAULT_SHOW_GOING, autoAccepts, canHostWomenOnly, canKnowAbout, makeDraftEvent, canSeeDetails, canSeeGoing, dayPartOf, forYou, hiddenTopicOf, isIn, sharedInterests, similarEvents, visibleInFeed, type Rsvp } from '@ktu/shared';
import { NOW, at, makeEvent } from '@ktu/shared/testing';

const rsvp = (status: Rsvp['status']): Rsvp => ({ eventId: 'x', status, createdAt: NOW.toISOString() });
const me = { interests: ['books', 'running'], follows: ['u2'] };

describe('canSeeDetails', () => {
  it('shows open events to everyone', () => {
    expect(canSeeDetails(makeEvent(), undefined)).toBe(true);
  });
  it('hides ask-to-join details until you are in', () => {
    const e = makeEvent({ joinMode: 'ask' });
    expect(canSeeDetails(e, undefined)).toBe(false);
    expect(canSeeDetails(e, rsvp('requested'))).toBe(false);
    expect(canSeeDetails(e, rsvp('going'))).toBe(true);
    expect(canSeeDetails(e, rsvp('reserved'))).toBe(true);
  });
});

describe('isIn', () => {
  it('counts going and reserved, not a pending request', () => {
    expect(isIn(rsvp('going'))).toBe(true);
    expect(isIn(rsvp('requested'))).toBe(false);
    expect(isIn(undefined)).toBe(false);
  });
});

describe('hidden topics ("never show me chess")', () => {
  const chess = makeEvent({ tags: ['chess', 'games'] });
  const me = { interests: [], follows: [], hidden: ['chess'] };

  it('keeps an event with a hidden topic out of the feed, even a public one', () => {
    expect(hiddenTopicOf(chess, me.hidden)).toBe('chess');
    expect(visibleInFeed(chess, me, undefined)).toBe(false);
    expect(visibleInFeed(makeEvent({ tags: ['games'] }), me, undefined)).toBe(true);
  });

  it('never hides something you already joined or asked to join', () => {
    const r: Rsvp = { eventId: chess.id, status: 'requested', createdAt: NOW.toISOString() };
    expect(visibleInFeed(chess, me, r)).toBe(true);
  });

  it('hides nothing when no topic is hidden', () => {
    expect(hiddenTopicOf(chess, [])).toBeUndefined();
    expect(hiddenTopicOf(chess, undefined)).toBeUndefined();
  });
});

describe('visibleInFeed', () => {
  it('always shows public events', () => {
    expect(visibleInFeed(makeEvent({ joinMode: 'ask' }), me, undefined)).toBe(true);
  });
  it('shows private events only on shared interests or a followed person going', () => {
    expect(visibleInFeed(makeEvent({ visibility: 'private', joinMode: 'ask', tags: ['books'] }), me, undefined)).toBe(true);
    expect(visibleInFeed(makeEvent({ visibility: 'private', joinMode: 'ask', tags: ['golf'] }), me, undefined)).toBe(false);
    expect(
      visibleInFeed(makeEvent({ visibility: 'private', joinMode: 'ask', tags: ['golf'], goingUserIds: ['u2'] }), me, undefined),
    ).toBe(true);
  });
  it('never shows invite-only events unless you are on them', () => {
    const e = makeEvent({ visibility: 'private', joinMode: 'invite', tags: ['books'] });
    expect(visibleInFeed(e, me, undefined)).toBe(false);
    expect(visibleInFeed(e, me, rsvp('going'))).toBe(true);
  });
});

describe('sharedInterests', () => {
  it('keeps the event tag order', () => {
    expect(sharedInterests(makeEvent({ tags: ['running', 'x', 'books'] }), me.interests)).toEqual(['running', 'books']);
  });
});

describe('dayPartOf', () => {
  it.each([
    [7, 'morning'],
    [13, 'afternoon'],
    [19, 'evening'],
    [23, 'night'],
    [2, 'night'],
  ])('%i:00 is %s', (h, part) => {
    expect(dayPartOf(at(1, h))).toBe(part);
  });
});

describe('similarEvents', () => {
  it('ranks by shared tags, same city, upcoming only', () => {
    const base = makeEvent({ tags: ['a', 'b', 'c'] });
    const two = makeEvent({ tags: ['a', 'b'], startsAt: at(3, 19) });
    const one = makeEvent({ tags: ['a'], startsAt: at(1, 19) });
    const other = makeEvent({ tags: ['a', 'b', 'c'], city: 'durres' });
    const past = makeEvent({ tags: ['a', 'b', 'c'], startsAt: at(-1, 19) });
    const none = makeEvent({ tags: ['z'] });
    expect(similarEvents(base, [base, one, two, other, past, none], NOW.getTime()).map((e) => e.id)).toEqual([two.id, one.id]);
  });
});

describe('forYou', () => {
  it('returns nothing rather than guessing when there is nothing to go on', () => {
    expect(forYou([makeEvent()], [], [])).toEqual([]);
  });
  it('uses interests and joined tags, best match first', () => {
    const a = makeEvent({ tags: ['books'] });
    const b = makeEvent({ tags: ['books', 'jazz'] });
    const c = makeEvent({ tags: ['golf'] });
    expect(forYou([a, b, c], ['books'], ['jazz']).map((e) => e.id)).toEqual([b.id, a.id]);
  });
});

describe('canSeeGoing (who sees where you go)', () => {
  const follower = { followedByGoer: true };
  const stranger = { followedByGoer: false };

  it('starts at nobody: a person who never chose is never named', () => {
    expect(DEFAULT_SHOW_GOING).toBe('nobody');
    expect(canSeeGoing(undefined, follower)).toBe(false);
    expect(canSeeGoing('nobody', follower)).toBe(false);
  });
  it('"people I follow" shows only to the people the goer follows', () => {
    expect(canSeeGoing('following', follower)).toBe(true);
    expect(canSeeGoing('following', stranger)).toBe(false);
  });
  it('"everyone" shows to anyone', () => {
    expect(canSeeGoing('everyone', stranger)).toBe(true);
  });
  it('the event host always sees who is coming', () => {
    expect(canSeeGoing('nobody', { followedByGoer: false, hostsEvent: true })).toBe(true);
  });
});

describe('autoAccepts (host lets a shared interest in)', () => {
  const auto = makeEvent({ joinMode: 'ask', acceptMode: 'interests', tags: ['books', 'discussion'] });
  it('lets in someone who shares a tag', () => {
    expect(autoAccepts(auto, ['books'])).toBe(true);
  });
  it('sends everyone else to the host', () => {
    expect(autoAccepts(auto, ['running'])).toBe(false);
  });
  it('never applies when the host answers every request, or the event is open', () => {
    expect(autoAccepts(makeEvent({ joinMode: 'ask', tags: ['books'] }), ['books'])).toBe(false);
    expect(autoAccepts(makeEvent({ acceptMode: 'interests', tags: ['books'] }), ['books'])).toBe(false);
  });
});

describe('women-only events (canKnowAbout)', () => {
  const womenOnly = makeEvent({ audience: 'women' });
  it('exist for women', () => {
    expect(canKnowAbout(womenOnly, 'woman')).toBe(true);
  });
  it('do not exist for anyone else: men, other, no answer, guests', () => {
    for (const g of ['man', 'other', 'unsaid', undefined] as const) expect(canKnowAbout(womenOnly, g)).toBe(false);
  });
  it('never hide a plan you already have, or your own draft', () => {
    expect(canKnowAbout(womenOnly, 'man', rsvp('going'))).toBe(true);
    expect(canKnowAbout(womenOnly, undefined, undefined, true)).toBe(true);
  });
  it('leave every other event alone', () => {
    for (const g of ['woman', 'man', undefined] as const) expect(canKnowAbout(makeEvent(), g)).toBe(true);
  });
  it('can only be made by a host who is a woman', () => {
    expect(canHostWomenOnly('woman')).toBe(true);
    for (const g of ['man', 'other', 'unsaid', undefined] as const) expect(canHostWomenOnly(g)).toBe(false);
  });
  it('carry the audience from the create form to the draft', () => {
    const base = { title: 'Ecje', description: '', venueName: 'Liqeni', tags: ['walk'], startsAt: at(1, 19), city: 'tirana' as const, neighborhood: 'liqeni' };
    expect(makeDraftEvent({ ...base, audience: 'women' }, 'd1').audience).toBe('women');
    expect(makeDraftEvent(base, 'd2').audience).toBeUndefined();
  });
});
