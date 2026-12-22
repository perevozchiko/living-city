// Russian and English texts. The language follows the browser, and can be switched in the menu.
const RU = {
  title: 'Живой город', subtitle: 'Построй свой город — а потом разрушь его',
  startEmpty: 'Пустой участок', startRandom: 'Случайный город', startShared: 'Открыть город по ссылке',
  hint: 'Выбери инструмент внизу и нажимай или веди по полю. Колесо или два пальца — приблизить, правая кнопка или два пальца — повернуть.',
  catLand: 'Земля', catHome: 'Дома', catCity: 'Город', catFun: 'Развлечения', catNature: 'Природа', catLife: 'Жители',
  grass: 'Трава', road: 'Дорога', water: 'Река', plaza: 'Площадь', sand: 'Песок', field: 'Поле', bulldoze: 'Снести',
  house: 'Домик', mansion: 'Особняк', apartment: 'Многоэтажка', skyscraper: 'Небоскрёб', tower: 'Башня', factory: 'Завод',
  cooling: 'Электростанция', shop: 'Кафе и магазин', hospital: 'Больница', townhall: 'Ратуша', castle: 'Замок', lighthouse: 'Маяк',
  turbine: 'Ветряк', ferris: 'Колесо обозрения', fountain: 'Фонтан', watertower: 'Водонапорная башня',
  tree: 'Дерево', pine: 'Ель', palm: 'Пальма', flowers: 'Цветы', rock: 'Камни', lamp: 'Фонарь',
  people: 'Люди', dog: 'Собака', cat: 'Кошка', cow: 'Корова', sheep: 'Овца', horse: 'Лошадь', chicken: 'Курица', duck: 'Утка',
  car: 'Машина', bus: 'Автобус', truck: 'Грузовик', taxi: 'Такси', boat: 'Лодка', birds: 'Птицы',
  camera: 'Камера', random: 'Случайный город', clear: 'Очистить', style: 'Стиль', day: 'День/ночь', sound: 'Звук',
  done: 'Готово!', doneHint: 'Город построен? Нажми «Готово», чтобы сохранить снимок и начать разрушать.',
  destroyTitle: 'Разрушение', rebuild: 'Вернуть город', backToBuild: 'Строить дальше', shot: 'Снимок', share: 'Ссылка',
  meteor: 'Метеорит', shower: 'Метеоритный дождь', missile: 'Ракета', airstrike: 'Бомбардировщик', tank: 'Танк',
  soldiers: 'Солдаты', bandits: 'Бандиты', zombies: 'Зомби', fire: 'Пожар', lightning: 'Молния', storm: 'Гроза',
  tornado: 'Торнадо', quake: 'Землетрясение', tsunami: 'Цунами', volcano: 'Вулкан', ufo: 'НЛО', mech: 'Гигантский робот',
  megaball: 'Мегашар', gravity: 'Невесомость', blackhole: 'Чёрная дыра', nuke: 'Ядерный взрыв',
  styles: { classic: 'Классика', pastel: 'Пастель', seaside: 'Приморье', winter: 'Зима', autumn: 'Осень', neon: 'Неон' },
  pop: 'жителей', bld: 'зданий', panic: 'в панике', hurt: 'пострадали', destroyed: 'разрушено',
  shotTitle: 'Твой город', shotSave: 'Сохранить картинку', shotShare: 'Поделиться', shotCopyLink: 'Скопировать ссылку на город', close: 'Закрыть',
  linkCopied: 'Ссылка скопирована. Кто её откроет, увидит твой город.', linkFail: 'Не удалось скопировать — вот ссылка:',
  nukeWarn: 'Воздушная тревога!', before: 'До', after: 'После', myCity: 'Мой город', builtWith: 'Построено в «Живом городе»',
  cantPlace: 'Здесь нельзя строить', sharedLoaded: 'Это город, которым с тобой поделились. Можно достраивать или разрушать.',
  lang: 'English', tip_destroy: 'Выбери катастрофу и нажми на город',
};
const EN = {
  title: 'Living City', subtitle: 'Build your own city — then destroy it',
  startEmpty: 'Empty plot', startRandom: 'Random city', startShared: 'Open shared city',
  hint: 'Pick a tool below, then tap or drag on the plot. Scroll or pinch to zoom, right-drag or two fingers to turn.',
  catLand: 'Land', catHome: 'Homes', catCity: 'City', catFun: 'Fun', catNature: 'Nature', catLife: 'Life',
  grass: 'Grass', road: 'Road', water: 'River', plaza: 'Plaza', sand: 'Sand', field: 'Field', bulldoze: 'Bulldoze',
  house: 'House', mansion: 'Mansion', apartment: 'Apartments', skyscraper: 'Skyscraper', tower: 'Tower', factory: 'Factory',
  cooling: 'Power plant', shop: 'Cafe & shop', hospital: 'Hospital', townhall: 'Town hall', castle: 'Castle', lighthouse: 'Lighthouse',
  turbine: 'Wind turbine', ferris: 'Ferris wheel', fountain: 'Fountain', watertower: 'Water tower',
  tree: 'Tree', pine: 'Fir', palm: 'Palm', flowers: 'Flowers', rock: 'Rocks', lamp: 'Street lamp',
  people: 'People', dog: 'Dog', cat: 'Cat', cow: 'Cow', sheep: 'Sheep', horse: 'Horse', chicken: 'Chicken', duck: 'Duck',
  car: 'Car', bus: 'Bus', truck: 'Truck', taxi: 'Taxi', boat: 'Boat', birds: 'Birds',
  camera: 'Camera', random: 'Random city', clear: 'Clear', style: 'Style', day: 'Day/night', sound: 'Sound',
  done: 'Done!', doneHint: 'City finished? Press “Done” to take a picture and start destroying.',
  destroyTitle: 'Destruction', rebuild: 'Restore city', backToBuild: 'Keep building', shot: 'Picture', share: 'Link',
  meteor: 'Meteor', shower: 'Meteor shower', missile: 'Missile', airstrike: 'Bomber', tank: 'Tank',
  soldiers: 'Soldiers', bandits: 'Bandits', zombies: 'Zombies', fire: 'Fire', lightning: 'Lightning', storm: 'Thunderstorm',
  tornado: 'Tornado', quake: 'Earthquake', tsunami: 'Tsunami', volcano: 'Volcano', ufo: 'UFO', mech: 'Giant robot',
  megaball: 'Mega ball', gravity: 'Zero gravity', blackhole: 'Black hole', nuke: 'Nuclear blast',
  styles: { classic: 'Classic', pastel: 'Pastel', seaside: 'Seaside', winter: 'Winter', autumn: 'Autumn', neon: 'Neon' },
  pop: 'people', bld: 'buildings', panic: 'panicking', hurt: 'hurt', destroyed: 'destroyed',
  shotTitle: 'Your city', shotSave: 'Save picture', shotShare: 'Share', shotCopyLink: 'Copy link to this city', close: 'Close',
  linkCopied: 'Link copied. Anyone who opens it will see your city.', linkFail: 'Could not copy — here is the link:',
  nukeWarn: 'Air raid warning!', before: 'Before', after: 'After', myCity: 'My city', builtWith: 'Built in Living City',
  cantPlace: 'Cannot build here', sharedLoaded: 'This is a city someone shared with you. Keep building or destroy it.',
  lang: 'Русский', tip_destroy: 'Pick a disaster and tap the city',
};
let lang = (localStorage.getItem('lc-lang') || navigator.language || 'en').toLowerCase().startsWith('ru') ? 'ru' : 'en';
export const t = (k) => (lang === 'ru' ? RU : EN)[k] ?? k;
export const getLang = () => lang;
export function toggleLang() {
  lang = lang === 'ru' ? 'en' : 'ru';
  localStorage.setItem('lc-lang', lang);
}
