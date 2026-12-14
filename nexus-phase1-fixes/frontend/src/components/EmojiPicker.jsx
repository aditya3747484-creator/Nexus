import React, { useMemo, useState } from 'react';
import { Search, Clock, Smile, Heart, Hand, Cat, Coffee, Sparkles, X } from 'lucide-react';

const RECENT_STORAGE_KEY = 'nexus_recent_emojis';

const EMOJI_CATEGORIES = [
  {
    id: 'smileys',
    label: 'Smileys',
    icon: Smile,
    items: [
      ['😀', 'grinning smile happy'], ['😃', 'smiley happy'], ['😄', 'smile laugh'],
      ['😁', 'grin teeth'], ['😆', 'laugh xd'], ['😅', 'sweat nervous laugh'],
      ['🤣', 'rofl laugh crying'], ['😂', 'joy laugh tears'], ['🙂', 'slight smile'],
      ['🙃', 'upside down'], ['😉', 'wink'], ['😊', 'blush happy'],
      ['😇', 'angel innocent'], ['🥰', 'hearts love'], ['😍', 'heart eyes love'],
      ['🤩', 'star struck'], ['😘', 'kiss love'], ['😗', 'kiss'],
      ['😚', 'kiss blush'], ['😙', 'kiss'], ['🥲', 'smiling tear'],
      ['😋', 'yum delicious'], ['😛', 'tongue'], ['😜', 'wink tongue'],
      ['🤪', 'zany crazy'], ['😝', 'squinting tongue'], ['🤑', 'money rich'],
      ['🤗', 'hug'], ['🤭', 'giggle hand over mouth'], ['🤫', 'shh quiet'],
      ['🤔', 'think hmm'], ['🤐', 'zipper quiet'], ['🤨', 'raised eyebrow'],
      ['😐', 'neutral'], ['😑', 'expressionless'], ['😶', 'no mouth'],
      ['😏', 'smirk'], ['😒', 'unamused'], ['🙄', 'eye roll'],
      ['😬', 'grimace awkward'], ['🤥', 'liar pinocchio'], ['😌', 'relieved'],
      ['😔', 'pensive sad'], ['😪', 'sleepy'], ['🤤', 'drool'],
      ['😴', 'sleep zzz'], ['😷', 'mask sick'], ['🤒', 'fever sick'],
      ['🤕', 'bandage hurt'], ['🤢', 'nauseated sick'], ['🤮', 'vomit'],
      ['🤧', 'sneeze'], ['🥵', 'hot sweat'], ['🥶', 'cold freeze'],
      ['🥴', 'woozy dizzy'], ['😵', 'dizzy'], ['🤯', 'mind blown'],
      ['🤠', 'cowboy'], ['🥳', 'party celebrate'], ['🥸', 'disguise'],
      ['😎', 'cool sunglasses'], ['🤓', 'nerd glasses'], ['🧐', 'monocle'],
      ['😕', 'confused'], ['😟', 'worried'], ['🙁', 'frown'],
      ['😮', 'open mouth wow'], ['😯', 'hushed'], ['😲', 'astonished'],
      ['😳', 'flushed embarrassed'], ['🥺', 'pleading puppy eyes'], ['😦', 'frowning'],
      ['😧', 'anguished'], ['😨', 'fearful'], ['😰', 'anxious sweat'],
      ['😥', 'sad relieved'], ['😢', 'cry sad'], ['😭', 'sob crying'],
      ['😱', 'scream shocked'], ['😖', 'confounded'], ['😣', 'persevere'],
      ['😞', 'disappointed'], ['😓', 'downcast sweat'], ['😩', 'weary'],
      ['😫', 'tired'], ['🥱', 'yawn sleepy'], ['😤', 'triumph huff'],
      ['😡', 'angry rage'], ['😠', 'angry mad'], ['🤬', 'cursing'],
      ['😈', 'smiling devil'], ['👿', 'angry devil'], ['💀', 'skull dead'],
      ['🤡', 'clown'], ['👻', 'ghost'], ['👽', 'alien'], ['🤖', 'robot']
    ]
  },
  {
    id: 'love',
    label: 'Love',
    icon: Heart,
    items: [
      ['❤️', 'red heart love'], ['🩷', 'pink heart'], ['🧡', 'orange heart'],
      ['💛', 'yellow heart'], ['💚', 'green heart'], ['💙', 'blue heart'],
      ['🩵', 'light blue heart'], ['💜', 'purple heart'], ['🖤', 'black heart'],
      ['🤍', 'white heart'], ['🤎', 'brown heart'], ['💔', 'broken heart'],
      ['❤️‍🔥', 'heart on fire'], ['❤️‍🩹', 'mending heart'], ['💕', 'two hearts'],
      ['💞', 'revolving hearts'], ['💓', 'beating heart'], ['💗', 'growing heart'],
      ['💖', 'sparkling heart'], ['💘', 'cupid arrow heart'], ['💝', 'gift heart'],
      ['🫶', 'heart hands'], ['🫂', 'hugging people'], ['💏', 'kiss couple'],
      ['💋', 'kiss mark lips'], ['💌', 'love letter'], ['🌹', 'rose flower'],
      ['🌷', 'tulip flower'], ['💐', 'bouquet flowers'], ['💍', 'ring']
    ]
  },
  {
    id: 'gestures',
    label: 'Gestures',
    icon: Hand,
    items: [
      ['👋', 'wave hello bye'], ['🤚', 'raised back hand'], ['🖐️', 'hand'],
      ['✋', 'stop high five'], ['🖖', 'vulcan'], ['👌', 'ok perfect'],
      ['🤌', 'pinched fingers'], ['🤏', 'pinch small'], ['✌️', 'peace victory'],
      ['🤞', 'crossed fingers luck'], ['🫰', 'finger heart'], ['🤟', 'love you'],
      ['🤘', 'rock on'], ['🤙', 'call me shaka'], ['👈', 'point left'],
      ['👉', 'point right'], ['👆', 'point up'], ['👇', 'point down'],
      ['☝️', 'index up'], ['👍', 'thumbs up like yes'], ['👎', 'thumbs down dislike no'],
      ['✊', 'fist'], ['👊', 'fist bump'], ['🤛', 'left fist'],
      ['🤜', 'right fist'], ['👏', 'clap applause'], ['🙌', 'raising hands hooray'],
      ['👐', 'open hands'], ['🤲', 'palms up'], ['🤝', 'handshake'],
      ['🙏', 'pray please thank you namaste'], ['💪', 'muscle strong'], ['👀', 'eyes look'],
      ['🧠', 'brain smart'], ['💃', 'dance woman'], ['🕺', 'dance man']
    ]
  },
  {
    id: 'nature',
    label: 'Nature',
    icon: Cat,
    items: [
      ['🐶', 'dog puppy'], ['🐱', 'cat kitty'], ['🐭', 'mouse'],
      ['🐹', 'hamster'], ['🐰', 'rabbit bunny'], ['🦊', 'fox'],
      ['🐻', 'bear'], ['🐼', 'panda'], ['🐨', 'koala'],
      ['🐯', 'tiger'], ['🦁', 'lion'], ['🐮', 'cow'],
      ['🐷', 'pig'], ['🐸', 'frog'], ['🐵', 'monkey'],
      ['🙈', 'see no evil monkey'], ['🙉', 'hear no evil'], ['🙊', 'speak no evil'],
      ['🐔', 'chicken'], ['🐧', 'penguin'], ['🐦', 'bird'],
      ['🦆', 'duck'], ['🦉', 'owl'], ['🦋', 'butterfly'],
      ['🐝', 'bee'], ['🐞', 'ladybug'], ['🐢', 'turtle'],
      ['🌸', 'cherry blossom'], ['🌺', 'hibiscus'], ['🌻', 'sunflower'],
      ['🌼', 'blossom'], ['🌱', 'seedling'], ['🌿', 'herb'],
      ['🍀', 'four leaf clover luck'], ['🌞', 'sun'], ['🌙', 'crescent moon'],
      ['⭐', 'star'], ['🌟', 'glowing star'], ['⚡', 'lightning'],
      ['🔥', 'fire lit hot'], ['🌈', 'rainbow'], ['☁️', 'cloud'],
      ['🌧️', 'rain'], ['❄️', 'snowflake cold'], ['🌊', 'wave ocean']
    ]
  },
  {
    id: 'food',
    label: 'Food',
    icon: Coffee,
    items: [
      ['☕', 'coffee tea chai'], ['🍵', 'tea matcha'], ['🧋', 'boba bubble tea'],
      ['🥤', 'soda drink'], ['🧃', 'juice'], ['🍺', 'beer'],
      ['🍷', 'wine'], ['🥂', 'cheers champagne'], ['🍕', 'pizza'],
      ['🍔', 'burger'], ['🍟', 'fries'], ['🌭', 'hotdog'],
      ['🌮', 'taco'], ['🌯', 'burrito'], ['🍜', 'noodles ramen'],
      ['🍝', 'pasta'], ['🍛', 'curry rice'], ['🍣', 'sushi'],
      ['🥟', 'dumpling momos'], ['🍦', 'ice cream'], ['🍩', 'donut'],
      ['🍪', 'cookie'], ['🎂', 'birthday cake'], ['🍰', 'cake slice'],
      ['🍫', 'chocolate'], ['🍬', 'candy'], ['🍿', 'popcorn'],
      ['🍎', 'apple'], ['🍓', 'strawberry'], ['🥭', 'mango'],
      ['🍉', 'watermelon'], ['🍇', 'grapes'], ['🥑', 'avocado']
    ]
  },
  {
    id: 'symbols',
    label: 'Symbols',
    icon: Sparkles,
    items: [
      ['✨', 'sparkles magic'], ['🎉', 'party confetti'], ['🎊', 'confetti ball'],
      ['🎈', 'balloon'], ['🎁', 'gift present'], ['🏆', 'trophy win'],
      ['🥇', 'gold medal'], ['🎯', 'target bullseye'], ['🎮', 'game controller'],
      ['🎧', 'headphones music'], ['🎵', 'music note'], ['🎶', 'music notes'],
      ['📸', 'camera photo'], ['🎬', 'movie clapper'], ['📱', 'phone'],
      ['💻', 'laptop computer'], ['✈️', 'airplane travel'], ['🚗', 'car'],
      ['🚀', 'rocket launch'], ['🏠', 'home house'], ['⏰', 'alarm clock'],
      ['💡', 'lightbulb idea'], ['📌', 'pin'], ['✅', 'check yes done'],
      ['❌', 'cross no wrong'], ['💯', '100 hundred'], ['❓', 'question'],
      ['❗', 'exclamation'], ['💬', 'speech bubble chat'], ['💤', 'zzz sleep'],
      ['🎶', 'song'], ['♾️', 'infinity']
    ]
  }
];

function getRecentEmojis() {
  try {
    const raw = localStorage.getItem(RECENT_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.slice(0, 24) : [];
  } catch {
    return [];
  }
}

function saveRecentEmoji(emoji) {
  try {
    const current = getRecentEmojis().filter((e) => e !== emoji);
    const next = [emoji, ...current].slice(0, 24);
    localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
    return next;
  } catch {
    return [];
  }
}

export default function EmojiPicker({ onSelect, onClose, title = 'Emojis' }) {
  const [activeCat, setActiveCat] = useState('smileys');
  const [search, setSearch] = useState('');
  const [recent, setRecent] = useState(getRecentEmojis);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return null;
    const matches = [];
    const seen = new Set();
    for (const cat of EMOJI_CATEGORIES) {
      for (const [emoji, keywords] of cat.items) {
        if (!seen.has(emoji) && (keywords.includes(q) || emoji.includes(q))) {
          seen.add(emoji);
          matches.push(emoji);
        }
      }
    }
    return matches;
  }, [search]);

  const handlePick = (emoji) => {
    setRecent(saveRecentEmoji(emoji));
    onSelect(emoji);
  };

  const activeCategoryObj = EMOJI_CATEGORIES.find((c) => c.id === activeCat) || EMOJI_CATEGORIES[0];

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="w-72 sm:w-80 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl overflow-hidden flex flex-col"
    >
      {/* Header + Search */}
      <div className="p-2.5 border-b border-zinc-100 dark:border-zinc-800 space-y-2">
        <div className="flex items-center justify-between px-0.5">
          <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">{title}</span>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-lg text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              aria-label="Close emoji picker"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <div className="relative">
          <Search className="h-3.5 w-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search emojis (heart, laugh, fire...)"
            className="w-full rounded-xl bg-zinc-100 dark:bg-zinc-800 pl-8 pr-3 py-1.5 text-xs outline-none focus:ring-2 focus:ring-indigo-500/40"
          />
        </div>
      </div>

      {/* Category tabs */}
      {!filteredItems && (
        <div className="flex items-center justify-around px-1.5 py-1 border-b border-zinc-100 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50">
          {recent.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveCat('recent')}
              title="Recent"
              className={`p-1.5 rounded-lg transition-colors ${
                activeCat === 'recent'
                  ? 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400'
                  : 'text-zinc-500 hover:bg-zinc-200/60 dark:hover:bg-zinc-800'
              }`}
            >
              <Clock className="h-4 w-4" />
            </button>
          )}
          {EMOJI_CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCat(cat.id)}
                title={cat.label}
                className={`p-1.5 rounded-lg transition-colors ${
                  activeCat === cat.id
                    ? 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400'
                    : 'text-zinc-500 hover:bg-zinc-200/60 dark:hover:bg-zinc-800'
                }`}
              >
                <Icon className="h-4 w-4" />
              </button>
            );
          })}
        </div>
      )}

      {/* Emoji grid */}
      <div className="h-52 overflow-y-auto p-2">
        {filteredItems ? (
          filteredItems.length === 0 ? (
            <p className="text-xs text-zinc-400 text-center py-8">
              No matching emojis. You can also use your phone&apos;s Gboard emoji key directly!
            </p>
          ) : (
            <div className="grid grid-cols-8 gap-1">
              {filteredItems.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => handlePick(emoji)}
                  className="h-8 w-8 flex items-center justify-center text-xl rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-transform active:scale-90"
                >
                  {emoji}
                </button>
              ))}
            </div>
          )
        ) : activeCat === 'recent' && recent.length > 0 ? (
          <div>
            <p className="text-[11px] font-medium text-zinc-400 px-1 mb-1">Recently Used</p>
            <div className="grid grid-cols-8 gap-1">
              {recent.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => handlePick(emoji)}
                  className="h-8 w-8 flex items-center justify-center text-xl rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-transform active:scale-90"
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div>
            <p className="text-[11px] font-medium text-zinc-400 px-1 mb-1">
              {activeCategoryObj.label}
            </p>
            <div className="grid grid-cols-8 gap-1">
              {activeCategoryObj.items.map(([emoji]) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => handlePick(emoji)}
                  className="h-8 w-8 flex items-center justify-center text-xl rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-transform active:scale-90"
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="px-2.5 py-1.5 border-t border-zinc-100 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-900/60 text-[10px] text-zinc-400 text-center">
        All Gboard &amp; system keyboard emojis are also supported directly
      </div>
    </div>
  );
}
