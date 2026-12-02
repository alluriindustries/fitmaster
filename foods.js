// Ritual reference food table. Values are per 100 g of the food as eaten, approximated from USDA FoodData Central
// reference entries (conf 'ref') or, for mixed dishes whose recipes vary a lot, typical home recipes (conf 'recipe').
// Packaged foods come live from Open Food Facts; anything here can be overridden with a custom food.
//
// n: [kcal, protein g, carbs g, fat g, fibre g, sugar g, saturated fat g, sodium mg]
// m: micronutrients where reliable: ca, fe, mg, k (mg), va (µg RAE), vc (mg), vd (µg), b12 (µg), fol (µg), zn (mg), o3 (g)
//    A micronutrient that is absent means "no reliable data", not zero.
// u: household units → grams (ml treated as grams for watery foods). d: default unit.
// t: diet tags. veg = vegetarian (may include dairy); vegan; egg; meat; fish; plus allergens dairy, gluten, nuts, peanuts, soy, shellfish.
// meal: when it is usually eaten (b breakfast, l lunch/dinner, s snack, d drink).

const F = (id, name, aliases, n, u, d, t, meal, m = {}, conf = 'ref') => ({ id, name, aliases, n, u: { g: 1, ...u }, d, t, meal, m, conf });

export const FOODS = [
  // ---- Eggs, dairy
  F('egg', 'Egg (boiled)', ['egg', 'eggs', 'boiled egg', 'hard boiled egg', 'poached egg'], [155, 12.6, 1.1, 10.6, 0, 1.1, 3.3, 124], { piece: 50, large: 50 }, 'piece', ['veg', 'egg'], 'bls', { ca: 50, fe: 1.2, k: 126, va: 149, vd: 2, b12: 1.1, fol: 44, zn: 1.0 }),
  F('eggwhite', 'Egg white', ['egg white', 'egg whites'], [52, 10.9, 0.7, 0.2, 0, 0.7, 0, 166], { piece: 33, cup: 243 }, 'piece', ['veg', 'egg'], 'b'),
  F('omelette', 'Omelette (2 eggs)', ['omelette', 'omelet', 'scrambled eggs', 'scrambled egg', 'fried egg', 'fried eggs', 'egg bhurji'], [160, 11, 1, 12, 0, 0.8, 3.5, 300], { piece: 120 }, 'piece', ['veg', 'egg'], 'bl', {}, 'recipe'),
  F('milk', 'Milk (whole)', ['milk', 'whole milk', 'full fat milk'], [61, 3.2, 4.8, 3.3, 0, 5.1, 1.9, 43], { cup: 244, glass: 250, ml: 1, tbsp: 15, splash: 30 }, 'cup', ['veg', 'dairy'], 'bd', { ca: 113, k: 132, vd: 1.3, b12: 0.45, va: 46 }),
  F('milk2', 'Milk (2%)', ['2% milk', 'low fat milk', 'reduced fat milk'], [50, 3.3, 4.8, 2, 0, 5.1, 1.3, 47], { cup: 244, glass: 250, ml: 1 }, 'cup', ['veg', 'dairy'], 'bd', { ca: 120, k: 140, vd: 1.2, b12: 0.5 }),
  F('skim', 'Milk (skim)', ['skim milk', 'skimmed milk', 'fat free milk'], [34, 3.4, 5, 0.1, 0, 5, 0.1, 42], { cup: 245, glass: 250, ml: 1 }, 'cup', ['veg', 'dairy'], 'bd', { ca: 122, k: 156, vd: 1.2, b12: 0.5 }),
  F('yogurt', 'Yogurt / curd (plain, whole)', ['yogurt', 'yoghurt', 'curd', 'dahi', 'plain yogurt'], [61, 3.5, 4.7, 3.3, 0, 4.7, 2.1, 46], { cup: 245, bowl: 200, tbsp: 15, container: 170 }, 'cup', ['veg', 'dairy'], 'bls', { ca: 121, k: 155, b12: 0.4, zn: 0.6 }),
  F('greekyog', 'Greek yogurt (non-fat)', ['greek yogurt', 'greek yoghurt', 'skyr'], [59, 10.2, 3.6, 0.4, 0, 3.2, 0.1, 36], { cup: 245, container: 170, tbsp: 15 }, 'container', ['veg', 'dairy'], 'bs', { ca: 110, k: 141, b12: 0.75, zn: 0.5 }),
  F('paneer', 'Paneer', ['paneer', 'cottage cheese indian'], [280, 19, 3, 21, 0, 2, 13, 20], { cup: 120, piece: 20, cube: 20 }, 'g', ['veg', 'dairy'], 'l', { ca: 480 }, 'recipe'),
  F('cheddar', 'Cheddar cheese', ['cheese', 'cheddar', 'cheddar cheese'], [403, 24.9, 1.3, 33.1, 0, 0.5, 21, 621], { slice: 28, oz: 28, tbsp: 7 }, 'slice', ['veg', 'dairy'], 'ls', { ca: 721, zn: 3.6, b12: 0.8, va: 265 }),
  F('mozzarella', 'Mozzarella', ['mozzarella'], [300, 22, 2.2, 22.4, 0, 1, 13.2, 627], { slice: 28, oz: 28, cup: 112 }, 'oz', ['veg', 'dairy'], 'l', { ca: 505 }),
  F('feta', 'Feta', ['feta'], [264, 14.2, 4.1, 21.3, 0, 4.1, 14.9, 917], { oz: 28, cup: 150, tbsp: 9 }, 'oz', ['veg', 'dairy'], 'l', { ca: 493 }),
  F('butter', 'Butter', ['butter'], [717, 0.9, 0.1, 81, 0, 0.1, 51, 576], { tbsp: 14, tsp: 5, pat: 5 }, 'tsp', ['veg', 'dairy'], 'bl', { va: 684 }),
  F('ghee', 'Ghee', ['ghee', 'clarified butter'], [900, 0, 0, 100, 0, 0, 62, 2], { tbsp: 13, tsp: 4.5 }, 'tsp', ['veg', 'dairy'], 'l'),
  F('icecream', 'Ice cream (vanilla)', ['ice cream', 'icecream'], [207, 3.5, 23.6, 11, 0.7, 21.2, 6.8, 80], { scoop: 66, cup: 132 }, 'scoop', ['veg', 'dairy'], 's', { ca: 128 }),
  F('lassi', 'Sweet lassi', ['lassi', 'sweet lassi', 'mango lassi'], [90, 3, 14, 2.5, 0, 13, 1.6, 50], { glass: 250, cup: 240 }, 'glass', ['veg', 'dairy'], 'd', { ca: 110 }, 'recipe'),

  // ---- Fruit
  F('banana', 'Banana', ['banana', 'bananas'], [89, 1.1, 22.8, 0.3, 2.6, 12.2, 0.1, 1], { piece: 118, small: 101, large: 136 }, 'piece', ['veg', 'vegan'], 'bs', { k: 358, mg: 27, vc: 8.7, fol: 20 }),
  F('apple', 'Apple', ['apple', 'apples'], [52, 0.3, 13.8, 0.2, 2.4, 10.4, 0, 1], { piece: 182 }, 'piece', ['veg', 'vegan'], 's', { k: 107, vc: 4.6 }),
  F('orange', 'Orange', ['orange', 'oranges'], [47, 0.9, 11.8, 0.1, 2.4, 9.4, 0, 0], { piece: 131 }, 'piece', ['veg', 'vegan'], 's', { ca: 40, k: 181, vc: 53, fol: 30 }),
  F('mango', 'Mango', ['mango', 'mangoes'], [60, 0.8, 15, 0.4, 1.6, 13.7, 0.1, 1], { piece: 200, cup: 165 }, 'cup', ['veg', 'vegan'], 's', { vc: 36, va: 54, k: 168 }),
  F('grapes', 'Grapes', ['grapes'], [69, 0.7, 18.1, 0.2, 0.9, 15.5, 0.1, 2], { cup: 151 }, 'cup', ['veg', 'vegan'], 's', { k: 191 }),
  F('strawberry', 'Strawberries', ['strawberries', 'strawberry'], [32, 0.7, 7.7, 0.3, 2, 4.9, 0, 1], { cup: 152, piece: 12 }, 'cup', ['veg', 'vegan'], 'bs', { vc: 59, k: 153, fol: 24 }),
  F('blueberry', 'Blueberries', ['blueberries', 'blueberry'], [57, 0.7, 14.5, 0.3, 2.4, 10, 0, 1], { cup: 148 }, 'cup', ['veg', 'vegan'], 'bs', { vc: 9.7, k: 77 }),
  F('dates', 'Dates (medjool)', ['dates', 'date', 'medjool'], [277, 1.8, 75, 0.2, 6.7, 66, 0, 1], { piece: 24 }, 'piece', ['veg', 'vegan'], 's', { k: 696, mg: 54 }),
  F('avocado', 'Avocado', ['avocado', 'avocados'], [160, 2, 8.5, 14.7, 6.7, 0.7, 2.1, 7], { piece: 150, half: 75 }, 'half', ['veg', 'vegan'], 'bl', { k: 485, fol: 81, mg: 29, vc: 10 }),

  // ---- Vegetables
  F('broccoli', 'Broccoli (cooked)', ['broccoli'], [35, 2.4, 7.2, 0.4, 3.3, 1.4, 0.1, 41], { cup: 156 }, 'cup', ['veg', 'vegan'], 'l', { ca: 40, k: 293, vc: 65, fol: 108, va: 77 }),
  F('spinach', 'Spinach (raw)', ['spinach', 'raw spinach', 'baby spinach'], [23, 2.9, 3.6, 0.4, 2.2, 0.4, 0.1, 79], { cup: 30 }, 'cup', ['veg', 'vegan'], 'l', { ca: 99, fe: 2.7, mg: 79, k: 558, va: 469, vc: 28, fol: 194 }),
  F('carrot', 'Carrot', ['carrot', 'carrots'], [41, 0.9, 9.6, 0.2, 2.8, 4.7, 0, 69], { piece: 61, cup: 128 }, 'piece', ['veg', 'vegan'], 'ls', { va: 835, k: 320 }),
  F('tomato', 'Tomato', ['tomato', 'tomatoes'], [18, 0.9, 3.9, 0.2, 1.2, 2.6, 0, 5], { piece: 123, cup: 180 }, 'piece', ['veg', 'vegan'], 'l', { vc: 14, k: 237 }),
  F('cucumber', 'Cucumber', ['cucumber', 'cucumbers'], [15, 0.7, 3.6, 0.1, 0.5, 1.7, 0, 2], { cup: 104, piece: 300 }, 'cup', ['veg', 'vegan'], 'l'),
  F('salad', 'Green salad (no dressing)', ['salad', 'green salad', 'garden salad', 'mixed greens'], [17, 1.5, 3, 0.2, 2, 1, 0, 30], { bowl: 100, cup: 50 }, 'bowl', ['veg', 'vegan'], 'l', {}, 'recipe'),
  F('potato', 'Potato (boiled)', ['potato', 'potatoes', 'boiled potato'], [87, 1.9, 20.1, 0.1, 1.8, 0.9, 0, 4], { piece: 150, cup: 156 }, 'piece', ['veg', 'vegan'], 'l', { k: 379, vc: 13 }),
  F('sweetpotato', 'Sweet potato (baked)', ['sweet potato', 'sweet potatoes', 'yam'], [90, 2, 20.7, 0.2, 3.3, 6.5, 0, 36], { piece: 130, cup: 200 }, 'piece', ['veg', 'vegan'], 'l', { va: 961, k: 475, vc: 19.6 }),
  F('fries', 'French fries', ['fries', 'french fries', 'chips fries'], [312, 3.4, 41, 15, 3.8, 0.3, 2.3, 210], { serving: 117, small: 71, large: 154 }, 'serving', ['veg', 'vegan'], 'ls'),

  // ---- Grains & breads
  F('rice', 'White rice (cooked)', ['rice', 'white rice', 'basmati rice', 'steamed rice', 'jeera rice', 'plain rice'], [130, 2.7, 28.2, 0.3, 0.4, 0.1, 0.1, 1], { cup: 158, bowl: 200, tbsp: 12, plate: 250 }, 'cup', ['veg', 'vegan'], 'l'),
  F('brownrice', 'Brown rice (cooked)', ['brown rice'], [123, 2.7, 25.6, 1, 1.6, 0.2, 0.3, 4], { cup: 195, bowl: 200 }, 'cup', ['veg', 'vegan'], 'l', { mg: 39 }),
  F('quinoa', 'Quinoa (cooked)', ['quinoa'], [120, 4.4, 21.3, 1.9, 2.8, 0.9, 0.2, 7], { cup: 185, bowl: 200 }, 'cup', ['veg', 'vegan'], 'l', { mg: 64, fe: 1.5, k: 172 }),
  F('oats', 'Oats (dry)', ['oats', 'rolled oats', 'dry oats'], [389, 16.9, 66.3, 6.9, 10.6, 0, 1.2, 2], { cup: 81, tbsp: 5, half: 40 }, 'half', ['veg', 'vegan', 'gluten'], 'b', { fe: 4.7, mg: 177, zn: 4 }),
  F('oatmeal', 'Oatmeal (cooked with water)', ['oatmeal', 'porridge', 'oat porridge'], [71, 2.5, 12, 1.5, 1.7, 0.3, 0.3, 49], { cup: 234, bowl: 234 }, 'bowl', ['veg', 'vegan', 'gluten'], 'b', { fe: 0.9, mg: 27 }),
  F('bread', 'White bread', ['bread', 'white bread', 'toast'], [265, 9, 49, 3.2, 2.7, 5, 0.7, 491], { slice: 28 }, 'slice', ['veg', 'vegan', 'gluten'], 'bl', { ca: 151, fe: 3.6 }),
  F('wwbread', 'Whole wheat bread', ['whole wheat bread', 'brown bread', 'wholegrain bread', 'multigrain bread'], [247, 13, 41, 3.4, 7, 6, 0.7, 450], { slice: 32 }, 'slice', ['veg', 'vegan', 'gluten'], 'bl', { fe: 2.5, mg: 75 }),
  F('pasta', 'Pasta (cooked)', ['pasta', 'spaghetti', 'penne', 'macaroni'], [158, 5.8, 30.9, 0.9, 1.8, 0.6, 0.2, 1], { cup: 140, plate: 250, bowl: 200 }, 'cup', ['veg', 'vegan', 'gluten'], 'l'),
  F('noodles', 'Noodles (cooked)', ['noodles', 'ramen', 'hakka noodles', 'lo mein', 'udon'], [138, 4.5, 25, 2, 1.2, 0.5, 0.4, 5], { cup: 160, bowl: 250, plate: 250 }, 'bowl', ['veg', 'vegan', 'gluten'], 'l', {}, 'recipe'),
  F('tortilla', 'Flour tortilla', ['tortilla', 'wrap', 'flour tortilla'], [304, 8, 50, 7.5, 3.5, 3, 2.7, 620], { piece: 45, large: 70 }, 'piece', ['veg', 'vegan', 'gluten'], 'l'),
  F('pita', 'Pita bread', ['pita', 'pita bread'], [275, 9.1, 55.7, 1.2, 2.2, 1.3, 0.2, 536], { piece: 60 }, 'piece', ['veg', 'vegan', 'gluten'], 'l'),
  F('cornflakes', 'Corn flakes', ['corn flakes', 'cornflakes', 'cereal'], [357, 7.5, 84, 0.4, 3.3, 9.5, 0.1, 729], { cup: 28, bowl: 40 }, 'bowl', ['veg', 'vegan'], 'b', { fe: 28 }),
  F('granola', 'Granola', ['granola', 'muesli'], [471, 10, 64, 20, 7, 24, 3.3, 26], { cup: 110, half: 55, bowl: 55 }, 'half', ['veg', 'vegan', 'gluten', 'nuts'], 'b'),

  // ---- Indian & South Indian
  F('roti', 'Roti / chapati', ['roti', 'rotis', 'chapati', 'chapatis', 'chapathi', 'phulka', 'fulka'], [280, 9, 50, 5, 6, 1, 0.8, 200], { piece: 40 }, 'piece', ['veg', 'vegan', 'gluten'], 'l', { fe: 2.5 }, 'recipe'),
  F('naan', 'Naan', ['naan', 'butter naan', 'garlic naan'], [310, 9.6, 50, 7, 2, 4, 1.8, 465], { piece: 90 }, 'piece', ['veg', 'dairy', 'gluten'], 'l', {}, 'recipe'),
  F('paratha', 'Paratha (plain)', ['paratha', 'parathas', 'aloo paratha'], [326, 6.4, 45, 13, 4, 1, 3, 380], { piece: 80 }, 'piece', ['veg', 'gluten'], 'bl', {}, 'recipe'),
  F('puri', 'Puri', ['puri', 'poori', 'puris'], [340, 6.5, 42, 16, 3, 1, 3, 300], { piece: 25 }, 'piece', ['veg', 'vegan', 'gluten'], 'bl', {}, 'recipe'),
  F('dosa', 'Dosa (plain)', ['dosa', 'dosas', 'plain dosa', 'sada dosa'], [165, 4, 27, 4.5, 1.5, 0.5, 0.6, 300], { piece: 90 }, 'piece', ['veg', 'vegan'], 'bl', {}, 'recipe'),
  F('masaladosa', 'Masala dosa', ['masala dosa'], [150, 3.5, 22, 5.5, 2, 1, 0.9, 320], { piece: 200 }, 'piece', ['veg', 'vegan'], 'bl', {}, 'recipe'),
  F('idli', 'Idli', ['idli', 'idlis', 'idly'], [130, 4, 27, 0.4, 1, 0.3, 0.1, 230], { piece: 40 }, 'piece', ['veg', 'vegan'], 'b', {}, 'recipe'),
  F('vada', 'Medu vada', ['vada', 'vadas', 'medu vada'], [290, 9, 27, 16, 4, 1, 2.5, 400], { piece: 50 }, 'piece', ['veg', 'vegan'], 'bs', {}, 'recipe'),
  F('uttapam', 'Uttapam', ['uttapam', 'uthappam'], [160, 4.5, 26, 4, 2, 1.5, 0.6, 300], { piece: 140 }, 'piece', ['veg', 'vegan'], 'b', {}, 'recipe'),
  F('pongal', 'Ven pongal', ['pongal', 'ven pongal'], [150, 4, 20, 6, 1.5, 0.5, 3, 300], { bowl: 200, cup: 200 }, 'bowl', ['veg', 'dairy'], 'b', {}, 'recipe'),
  F('upma', 'Upma', ['upma', 'rava upma'], [120, 3, 18, 4, 1.5, 1, 0.6, 300], { bowl: 200, cup: 200, plate: 200 }, 'bowl', ['veg', 'gluten'], 'b', {}, 'recipe'),
  F('poha', 'Poha', ['poha', 'aval'], [130, 2.5, 23, 3.5, 1.2, 1, 0.5, 250], { bowl: 180, plate: 180, cup: 160 }, 'bowl', ['veg', 'vegan', 'peanuts'], 'b', { fe: 2 }, 'recipe'),
  F('sambar', 'Sambar', ['sambar', 'sambhar'], [65, 3, 9, 2, 2.5, 2, 0.3, 330], { bowl: 200, cup: 240, ladle: 100 }, 'bowl', ['veg', 'vegan'], 'l', {}, 'recipe'),
  F('rasam', 'Rasam', ['rasam'], [30, 1, 5, 0.8, 0.8, 1.5, 0.1, 380], { bowl: 200, cup: 240 }, 'cup', ['veg', 'vegan'], 'l', {}, 'recipe'),
  F('chutney', 'Coconut chutney', ['chutney', 'coconut chutney'], [180, 2.5, 8, 16, 4.5, 2, 13, 300], { tbsp: 15, bowl: 50 }, 'tbsp', ['veg', 'vegan'], 'b', {}, 'recipe'),
  F('dal', 'Dal (cooked, with tadka)', ['dal', 'daal', 'dhal', 'toor dal', 'moong dal', 'masoor dal', 'dal tadka', 'dal fry', 'lentil curry'], [120, 6.5, 16, 3.5, 4, 1, 0.6, 250], { cup: 240, bowl: 200, ladle: 100 }, 'bowl', ['veg', 'vegan'], 'l', { fe: 2, k: 300, fol: 90 }, 'recipe'),
  F('rajma', 'Rajma curry', ['rajma', 'rajma curry', 'kidney bean curry'], [130, 6, 17, 4.5, 5, 2, 0.6, 300], { bowl: 200, cup: 240 }, 'bowl', ['veg', 'vegan'], 'l', { fe: 2 }, 'recipe'),
  F('chole', 'Chole / chana masala', ['chole', 'chana masala', 'chickpea curry', 'chana'], [160, 7, 20, 5.5, 6, 3, 0.8, 350], { bowl: 200, cup: 240 }, 'bowl', ['veg', 'vegan'], 'l', { fe: 2.4 }, 'recipe'),
  F('paneercurry', 'Paneer curry', ['paneer curry', 'paneer butter masala', 'shahi paneer', 'kadai paneer', 'paneer masala', 'matar paneer'], [200, 8.5, 7, 15.5, 1.5, 3, 8, 400], { bowl: 200, cup: 240 }, 'bowl', ['veg', 'dairy'], 'l', { ca: 200 }, 'recipe'),
  F('palakpaneer', 'Palak paneer', ['palak paneer', 'saag paneer'], [150, 7, 6, 11, 2, 1.5, 5.5, 350], { bowl: 200, cup: 240 }, 'bowl', ['veg', 'dairy'], 'l', { ca: 200, fe: 1.8, va: 300 }, 'recipe'),
  F('aloosabzi', 'Potato sabzi', ['aloo sabzi', 'aloo', 'potato curry', 'potato sabzi', 'aloo gobi'], [120, 2, 15, 6, 2, 1.5, 0.8, 300], { bowl: 150, cup: 200 }, 'bowl', ['veg', 'vegan'], 'l', {}, 'recipe'),
  F('vegcurry', 'Mixed vegetable curry', ['vegetable curry', 'mixed veg', 'mixed vegetable curry', 'sabzi', 'subzi', 'veg curry', 'poriyal', 'thoran'], [100, 2.5, 10, 5.5, 3, 3, 0.8, 300], { bowl: 150, cup: 200 }, 'bowl', ['veg', 'vegan'], 'l', {}, 'recipe'),
  F('chickencurry', 'Chicken curry', ['chicken curry', 'chicken masala', 'chicken gravy'], [150, 13, 5, 9, 1, 2, 2.5, 400], { bowl: 200, cup: 240 }, 'bowl', ['meat'], 'l', {}, 'recipe'),
  F('butterchicken', 'Butter chicken', ['butter chicken', 'chicken makhani', 'chicken tikka masala'], [200, 13, 6, 14, 1, 3.5, 7, 450], { bowl: 200, cup: 240 }, 'bowl', ['meat', 'dairy'], 'l', {}, 'recipe'),
  F('fishcurry', 'Fish curry', ['fish curry', 'meen curry'], [120, 13, 4, 6, 1, 1.5, 2, 400], { bowl: 200, cup: 240 }, 'bowl', ['fish'], 'l', {}, 'recipe'),
  F('eggcurry', 'Egg curry', ['egg curry', 'egg masala'], [140, 8, 5, 10, 1, 2, 2.5, 350], { bowl: 200, cup: 240 }, 'bowl', ['veg', 'egg'], 'l', {}, 'recipe'),
  F('chickenbiryani', 'Chicken biryani', ['chicken biryani', 'biryani', 'biriyani'], [170, 8, 22, 5.5, 1, 1, 1.8, 350], { plate: 350, cup: 200, bowl: 250 }, 'plate', ['meat'], 'l', {}, 'recipe'),
  F('vegbiryani', 'Veg biryani / pulao', ['veg biryani', 'vegetable biryani', 'pulao', 'pulav', 'veg pulao'], [155, 3.5, 25, 4.5, 2, 1.5, 1, 330], { plate: 300, cup: 200, bowl: 250 }, 'plate', ['veg', 'vegan'], 'l', {}, 'recipe'),
  F('khichdi', 'Khichdi', ['khichdi', 'khichri'], [120, 4.5, 20, 2.5, 2.5, 0.5, 0.8, 250], { bowl: 250, cup: 240 }, 'bowl', ['veg'], 'l', {}, 'recipe'),
  F('curdrice', 'Curd rice', ['curd rice', 'thayir sadam', 'dahi chawal'], [120, 3.5, 18, 3.5, 0.4, 2, 2, 250], { bowl: 250, cup: 240 }, 'bowl', ['veg', 'dairy'], 'l', { ca: 80 }, 'recipe'),
  F('lemonrice', 'Lemon rice', ['lemon rice', 'chitranna', 'tamarind rice', 'puliyogare'], [170, 3, 28, 5, 1, 0.5, 0.7, 320], { bowl: 250, cup: 200, plate: 250 }, 'bowl', ['veg', 'vegan', 'peanuts'], 'l', {}, 'recipe'),
  F('raita', 'Raita', ['raita'], [70, 3, 5, 4, 0.5, 4, 2.5, 200], { bowl: 150, cup: 245, tbsp: 15 }, 'bowl', ['veg', 'dairy'], 'l', { ca: 100 }, 'recipe'),
  F('samosa', 'Samosa', ['samosa', 'samosas'], [308, 5, 32, 17.5, 3, 2, 3, 420], { piece: 70 }, 'piece', ['veg', 'vegan', 'gluten'], 's', {}, 'recipe'),
  F('pakora', 'Pakora / bhaji', ['pakora', 'pakoras', 'pakoda', 'bhaji', 'bajji'], [300, 7, 28, 18, 4, 2, 2.5, 400], { piece: 20, plate: 120 }, 'piece', ['veg', 'vegan'], 's', {}, 'recipe'),
  F('gulabjamun', 'Gulab jamun', ['gulab jamun', 'gulab jamuns'], [325, 5, 50, 12, 0.5, 38, 5, 50], { piece: 40 }, 'piece', ['veg', 'dairy', 'gluten'], 's', {}, 'recipe'),
  F('chai', 'Masala chai (milk & sugar)', ['chai', 'tea', 'masala chai', 'milk tea', 'tea with milk'], [55, 1.8, 8, 1.8, 0, 7.5, 1.1, 20], { cup: 150, glass: 200 }, 'cup', ['veg', 'dairy'], 'd', { ca: 60 }, 'recipe'),

  // ---- Protein foods
  F('chickenbreast', 'Chicken breast (cooked)', ['chicken breast', 'grilled chicken', 'chicken', 'baked chicken', 'roast chicken'], [165, 31, 0, 3.6, 0, 0, 1, 74], { piece: 172, oz: 28, cup: 140 }, 'g', ['meat'], 'l', { k: 256, b12: 0.3, zn: 1, fe: 1 }),
  F('chickenthigh', 'Chicken thigh (cooked)', ['chicken thigh', 'chicken thighs'], [209, 26, 0, 10.9, 0, 0, 3, 95], { piece: 116, oz: 28 }, 'piece', ['meat'], 'l', { zn: 2.4 }),
  F('beef', 'Ground beef 85% (cooked)', ['ground beef', 'minced beef', 'beef mince', 'hamburger patty', 'beef patty'], [250, 26, 0, 15, 0, 0, 5.9, 72], { oz: 28, patty: 85, cup: 140 }, 'patty', ['meat'], 'l', { fe: 2.6, zn: 6.3, b12: 2.6 }),
  F('steak', 'Beef steak (cooked)', ['steak', 'sirloin', 'ribeye', 'beef steak'], [230, 29, 0, 12, 0, 0, 4.8, 60], { oz: 28, piece: 200 }, 'piece', ['meat'], 'l', { fe: 2.7, zn: 6, b12: 2 }),
  F('salmon', 'Salmon (cooked)', ['salmon'], [206, 22.1, 0, 12.4, 0, 0, 2.5, 61], { piece: 150, fillet: 150, oz: 28 }, 'fillet', ['fish'], 'l', { k: 384, vd: 13, b12: 2.8, o3: 2.3 }),
  F('tuna', 'Tuna (canned in water)', ['tuna', 'canned tuna', 'tuna can'], [116, 25.5, 0, 0.8, 0, 0, 0.2, 338], { can: 120, oz: 28, cup: 154 }, 'can', ['fish'], 'l', { b12: 2.5, vd: 1.7, o3: 0.27 }),
  F('shrimp', 'Shrimp / prawns (cooked)', ['shrimp', 'prawns', 'prawn'], [99, 24, 0.2, 0.3, 0, 0, 0.1, 111], { oz: 28, piece: 6, cup: 145 }, 'g', ['fish', 'shellfish'], 'l', { zn: 1.6, b12: 1.1 }),
  F('bacon', 'Bacon (cooked)', ['bacon'], [541, 37, 1.4, 42, 0, 0, 14, 1717], { slice: 8 }, 'slice', ['meat'], 'b'),
  F('tofu', 'Tofu (firm)', ['tofu', 'firm tofu'], [144, 17.3, 2.8, 8.7, 2.3, 0.6, 1.3, 14], { cup: 252, piece: 85, block: 400 }, 'piece', ['veg', 'vegan', 'soy'], 'l', { ca: 683, fe: 2.7, mg: 58 }),
  F('lentils', 'Lentils (boiled)', ['lentils', 'boiled lentils'], [116, 9, 20.1, 0.4, 7.9, 1.8, 0.1, 2], { cup: 198, bowl: 200 }, 'cup', ['veg', 'vegan'], 'l', { fe: 3.3, fol: 181, k: 369, mg: 36, zn: 1.3 }),
  F('chickpeas', 'Chickpeas (boiled)', ['chickpeas', 'garbanzo', 'boiled chana'], [164, 8.9, 27.4, 2.6, 7.6, 4.8, 0.3, 7], { cup: 164 }, 'cup', ['veg', 'vegan'], 'ls', { fe: 2.9, fol: 172, mg: 48, zn: 1.5 }),
  F('blackbeans', 'Black beans (boiled)', ['black beans', 'beans', 'kidney beans'], [132, 8.9, 23.7, 0.5, 8.7, 0.3, 0.1, 1], { cup: 172 }, 'cup', ['veg', 'vegan'], 'l', { fe: 2.1, fol: 149, mg: 70, k: 355 }),
  F('whey', 'Whey protein powder', ['whey', 'protein powder', 'protein shake', 'whey protein', 'scoop of protein'], [380, 78, 8, 5, 0, 4, 2.5, 300], { scoop: 30 }, 'scoop', ['veg', 'dairy'], 'sd', { ca: 400 }, 'recipe'),
  F('proteinbar', 'Protein bar', ['protein bar'], [350, 30, 38, 10, 8, 8, 4, 250], { bar: 60, piece: 60 }, 'bar', ['veg', 'dairy'], 's', {}, 'recipe'),

  // ---- Nuts, seeds, fats, spreads
  F('almonds', 'Almonds', ['almonds', 'almond', 'badam'], [579, 21.2, 21.6, 49.9, 12.5, 4.4, 3.8, 1], { handful: 28, piece: 1.2, cup: 143, oz: 28 }, 'handful', ['veg', 'vegan', 'nuts'], 's', { ca: 269, fe: 3.7, mg: 270, k: 733, zn: 3.1 }),
  F('peanuts', 'Peanuts', ['peanuts', 'groundnuts'], [567, 25.8, 16.1, 49.2, 8.5, 4, 6.3, 18], { handful: 28, oz: 28, cup: 146 }, 'handful', ['veg', 'vegan', 'peanuts'], 's', { mg: 168, k: 705, zn: 3.3, fol: 240 }),
  F('walnuts', 'Walnuts', ['walnuts', 'walnut'], [654, 15.2, 13.7, 65.2, 6.7, 2.6, 6.1, 2], { handful: 28, oz: 28 }, 'handful', ['veg', 'vegan', 'nuts'], 's', { mg: 158, o3: 9.1 }),
  F('cashews', 'Cashews', ['cashews', 'cashew', 'kaju'], [553, 18.2, 30.2, 43.9, 3.3, 5.9, 7.8, 12], { handful: 28, oz: 28 }, 'handful', ['veg', 'vegan', 'nuts'], 's', { mg: 292, zn: 5.8, fe: 6.7 }),
  F('chia', 'Chia seeds', ['chia', 'chia seeds'], [486, 16.5, 42.1, 30.7, 34.4, 0, 3.3, 16], { tbsp: 12 }, 'tbsp', ['veg', 'vegan'], 'b', { ca: 631, mg: 335, o3: 17.8 }),
  F('pb', 'Peanut butter', ['peanut butter'], [588, 25, 20, 50, 6, 9, 10, 430], { tbsp: 16, tsp: 5 }, 'tbsp', ['veg', 'vegan', 'peanuts'], 'bs', { mg: 154, k: 649 }),
  F('oliveoil', 'Olive oil', ['olive oil'], [884, 0, 0, 100, 0, 0, 13.8, 2], { tbsp: 13.5, tsp: 4.5 }, 'tbsp', ['veg', 'vegan'], 'l'),
  F('oil', 'Cooking oil', ['oil', 'vegetable oil', 'canola oil', 'sunflower oil', 'coconut oil'], [884, 0, 0, 100, 0, 0, 7.4, 0], { tbsp: 13.6, tsp: 4.5 }, 'tbsp', ['veg', 'vegan'], 'l'),
  F('hummus', 'Hummus', ['hummus', 'houmous'], [166, 7.9, 14.3, 9.6, 6, 0.3, 1.4, 379], { tbsp: 15, cup: 246 }, 'tbsp', ['veg', 'vegan'], 'ls', { fe: 2.4, fol: 83 }),
  F('mayo', 'Mayonnaise', ['mayo', 'mayonnaise'], [680, 1, 0.6, 75, 0, 0.6, 11.7, 635], { tbsp: 14 }, 'tbsp', ['veg', 'egg'], 'l'),
  F('ketchup', 'Ketchup', ['ketchup', 'tomato sauce'], [101, 1, 27, 0.1, 0.3, 22, 0, 907], { tbsp: 17 }, 'tbsp', ['veg', 'vegan'], 'l'),
  F('honey', 'Honey', ['honey'], [304, 0.3, 82.4, 0, 0.2, 82.1, 0, 4], { tbsp: 21, tsp: 7 }, 'tsp', ['veg'], 'b'),
  F('sugar', 'Sugar', ['sugar'], [387, 0, 100, 0, 0, 100, 0, 1], { tsp: 4, tbsp: 12.5, cube: 4 }, 'tsp', ['veg', 'vegan'], 'd'),
  F('jam', 'Jam', ['jam', 'jelly', 'preserves'], [278, 0.4, 69, 0.1, 1, 48, 0, 32], { tbsp: 20, tsp: 7 }, 'tbsp', ['veg', 'vegan'], 'b'),

  // ---- Mixed dishes & snacks (North American, Asian, Mediterranean)
  F('pizza', 'Pizza (cheese)', ['pizza', 'cheese pizza', 'pepperoni pizza'], [266, 11.4, 33, 9.7, 2.3, 3.6, 4.5, 598], { slice: 107 }, 'slice', ['veg', 'dairy', 'gluten'], 'l', { ca: 201 }),
  F('burger', 'Hamburger (single, with bun)', ['burger', 'hamburger', 'cheeseburger'], [250, 12.8, 27, 10, 1.3, 5.5, 3.6, 480], { piece: 110 }, 'piece', ['meat', 'gluten'], 'l', {}, 'recipe'),
  F('sandwich', 'Sandwich (turkey or chicken)', ['sandwich', 'turkey sandwich', 'chicken sandwich', 'sub'], [220, 13, 26, 7, 2, 4, 2, 600], { piece: 200 }, 'piece', ['meat', 'gluten'], 'l', {}, 'recipe'),
  F('friedrice', 'Fried rice', ['fried rice', 'egg fried rice', 'chicken fried rice'], [175, 4.5, 25, 6, 1, 1, 1, 400], { cup: 160, plate: 300, bowl: 250 }, 'plate', ['veg', 'egg'], 'l', {}, 'recipe'),
  F('sushi', 'Sushi roll', ['sushi', 'sushi roll', 'maki', 'california roll'], [145, 4.4, 27, 2.3, 1.2, 4, 0.4, 420], { piece: 30, roll: 180 }, 'piece', ['fish'], 'l', {}, 'recipe'),
  F('falafel', 'Falafel', ['falafel'], [333, 13.3, 31.8, 17.8, 4.9, 2, 2.4, 294], { piece: 17 }, 'piece', ['veg', 'vegan'], 'l'),
  F('chips', 'Potato chips', ['chips', 'potato chips', 'crisps'], [536, 7, 53, 35, 4.4, 0.3, 3.5, 525], { bag: 28, handful: 15, oz: 28 }, 'bag', ['veg', 'vegan'], 's'),
  F('cookie', 'Chocolate chip cookie', ['cookie', 'cookies', 'biscuit', 'biscuits'], [488, 5.4, 64, 24, 2, 33, 9, 340], { piece: 15 }, 'piece', ['veg', 'dairy', 'gluten'], 's'),
  F('darkchoc', 'Dark chocolate (70%)', ['dark chocolate', 'chocolate'], [598, 7.8, 45.9, 42.6, 10.9, 24, 24.5, 20], { piece: 10, square: 10, bar: 100 }, 'square', ['veg', 'vegan'], 's', { fe: 11.9, mg: 228, zn: 3.3 }),

  // ---- Drinks
  F('plaintea', 'Tea (no milk or sugar)', ['black tea', 'green tea', 'herbal tea', 'plain tea'], [1, 0, 0.2, 0, 0, 0, 0, 3], { cup: 240, mug: 300 }, 'cup', ['veg', 'vegan'], 'd'),
  F('coffee', 'Coffee (black)', ['coffee', 'black coffee', 'americano', 'espresso'], [1, 0.1, 0, 0, 0, 0, 0, 2], { cup: 240, mug: 300, shot: 30 }, 'cup', ['veg', 'vegan'], 'd', { k: 49 }),
  F('coffeemilk', 'Coffee with milk', ['coffee with milk', 'latte', 'cappuccino', 'flat white', 'filter coffee'], [30, 1.6, 2.4, 1.5, 0, 2.4, 0.9, 25], { cup: 240, mug: 300, small: 240, large: 400 }, 'cup', ['veg', 'dairy'], 'd', { ca: 55 }, 'recipe'),
  F('oj', 'Orange juice', ['orange juice', 'juice', 'oj'], [45, 0.7, 10.4, 0.2, 0.2, 8.4, 0, 1], { glass: 250, cup: 248 }, 'glass', ['veg', 'vegan'], 'd', { vc: 50, k: 200, fol: 30 }),
  F('cola', 'Cola / soft drink', ['coke', 'cola', 'soda', 'soft drink', 'pepsi', 'sprite'], [42, 0, 10.6, 0, 0, 10.6, 0, 4], { can: 355, glass: 250, bottle: 500 }, 'can', ['veg', 'vegan'], 'd'),
  F('beer', 'Beer', ['beer', 'lager'], [43, 0.5, 3.6, 0, 0, 0, 0, 4], { can: 355, bottle: 330, pint: 473 }, 'can', ['veg', 'vegan', 'gluten'], 'd'),
  F('wine', 'Wine', ['wine', 'red wine', 'white wine'], [85, 0.1, 2.6, 0, 0, 0.6, 0, 4], { glass: 150 }, 'glass', ['veg', 'vegan'], 'd'),
  F('coconutwater', 'Coconut water', ['coconut water', 'tender coconut'], [19, 0.7, 3.7, 0.2, 1.1, 2.6, 0.2, 105], { glass: 240, cup: 240 }, 'glass', ['veg', 'vegan'], 'd', { k: 250 }),
  F('almondmilk', 'Almond milk (unsweetened)', ['almond milk'], [15, 0.6, 0.6, 1.2, 0.3, 0, 0.1, 72], { cup: 240, glass: 250 }, 'cup', ['veg', 'vegan', 'nuts'], 'bd', { ca: 184 }),
  F('soymilk', 'Soy milk', ['soy milk', 'soya milk'], [54, 3.3, 6.3, 1.8, 0.6, 4, 0.2, 51], { cup: 243, glass: 250 }, 'cup', ['veg', 'vegan', 'soy'], 'bd', { ca: 123 }),
];

export const FOOD_BY_ID = Object.fromEntries(FOODS.map((f) => [f.id, f]));
