// Generated from data/en_US.txt (SCOWL / ESDB); source and license are included.
// The frequency list is an intentionally small local ranking of common English words.
globalThis.QuietTypeData = (() => {
  const corrections = {
    teh:'the', recieve:'receive', recive:'receive', definately:'definitely', definitly:'definitely',
    seperate:'separate', seprate:'separate', becuase:'because', beacuse:'because', adress:'address',
    addres:'address', thier:'their', writting:'writing', writeing:'writing', occured:'occurred',
    luv:'love', cookis:'cookies',
    ocurred:'occurred', tommorow:'tomorrow', tommorrow:'tomorrow', untill:'until', wich:'which',
    whcih:'which', thier:'their', freind:'friend', recieveing:'receiving', acheive:'achieve',
    acheived:'achieved', acheivement:'achievement', beleive:'believe', beleive:'believe',
    begining:'beginning', goverment:'government', enviroment:'environment', responsibilty:'responsibility',
    independant:'independent', seperate:'separate', occassion:'occasion', occassionally:'occasionally',
    succesful:'successful', sucessful:'successful', sucess:'success', succes:'success', accomodate:'accommodate',
    accomodation:'accommodation', arguemnt:'argument', arguement:'argument', calender:'calendar',
    collegue:'colleague', comming:'coming', concious:'conscious', curiousity:'curiosity',
    embarass:'embarrass', embarassed:'embarrassed', existance:'existence', experiance:'experience',
    febuary:'February', foriegn:'foreign', fourty:'forty', gaurd:'guard', grammer:'grammar',
    happend:'happened', harras:'harass', harrass:'harass', imediately:'immediately',
    imediate:'immediate', interupt:'interrupt', knowlege:'knowledge', liason:'liaison',
    libary:'library', maintenence:'maintenance', neccessary:'necessary', necesary:'necessary',
    noticable:'noticeable', occurance:'occurrence', occured:'occurred', persue:'pursue',
    posession:'possession', prefered:'preferred', priviledge:'privilege', publically:'publicly',
    relevent:'relevant', repitition:'repetition', restaraunt:'restaurant', rythm:'rhythm',
    sieze:'seize', similiar:'similar', speach:'speech', sucessful:'successful', suprise:'surprise',
    thier:'their', truely:'truly', wierd:'weird', acheive:'achieve', adress:'address',
    alchohol:'alcohol', allready:'already', alot:'a lot', amature:'amateur', apparant:'apparent',
    aparent:'apparent', arguement:'argument', basicly:'basically', begining:'beginning',
    buisness:'business', charachter:'character', cheif:'chief', choosen:'chosen', definately:'definitely',
    dissapear:'disappear', dissapoint:'disappoint', embarasing:'embarrassing', finaly:'finally',
    lisence:'license', mispell:'misspell', occured:'occurred', reccomend:'recommend',
    recomend:'recommend', refered:'referred', tommorow:'tomorrow', usefull:'useful',
    wouldnt:'wouldn\'t', couldnt:'couldn\'t', shouldnt:'shouldn\'t', dont:'don\'t', doesnt:'doesn\'t',
    didnt:'didn\'t', cant:'can\'t', wont:'won\'t', isnt:'isn\'t', arent:'aren\'t', wasnt:'wasn\'t',
    werent:'weren\'t', havent:'haven\'t', hasnt:'hasn\'t', hadnt:'hadn\'t', mustnt:'mustn\'t',
    mightnt:'mightn\'t', im:'I\'m', ive:'I\'ve', youre:'you\'re',
    theyre:'they\'re', weve:'we\'ve', theyve:'they\'ve', thats:'that\'s', whats:'what\'s',
    whos:'who\'s', heres:'here\'s', theres:'there\'s'
  };
  const common = (`the be to of and a in that have i it for not on with he as you do at this but his by from they we say her she or an will my one all would there their what so up out if about who get which go me when make can like time no just him know take people into year your good some could them see other than then now look only come its over think also back after use two how our work first well way even new want because these give day most us
    hello thanks thank school home work class church bed office house food welcome going coming leave goes went need want try like would can should could must may might go eat run write read play see was were been being am is are do did does had has have hello friend today tomorrow monday tuesday january london paris africa kenya america english computer browser keyboard message email text typing words spelling correct quickly please sorry great beautiful important different people person child children man woman world life hand eye head place thing right wrong left here there where why while before again around between under over through without during against another every each few many much more less very too to your you're their they're there its it's then than were we're weather whether form from four for hear here whole hole peace piece accept except affect effect aloud allowed advice advise lose loose quiet quite quite sure about always almost already although among answer anyone anything anywhere asked away became become beginning believe better building business called cannot change city close country course create decided example family father fatherly feeling follow found friend future general get given government group happen hard heard high history idea information inside interest issue later least local long matter means moment money move name national nature nothing number often open order others part party place plan play point possible power problem public question real reason result right room school second several short since small social something sound start state still system tell test than these thing think though thought together told total toward turn until used using value voice water watching whether whole woman writing wrote yeah`).trim().split(/\s+/);
  const frequencies = Object.create(null);
  common.forEach((word, index) => { if (!(word in frequencies)) frequencies[word] = common.length - index; });
  const properNames = new Set(('John Mary James Robert Michael David William Richard Thomas Daniel Sarah Emma Olivia Sophia London Nairobi Africa Kenya America Monday January February Google Chrome').toLowerCase().split(/\s+/));
  // Store canonical casing separately; matching is case-insensitive.
  const properCase = Object.fromEntries(('John Mary James Robert Michael David William Richard Thomas Daniel Sarah Emma Olivia Sophia London Nairobi Africa Kenya America Monday January February').split(/\s+/).map(w => [w.toLowerCase(), w]));
  return { corrections, frequencies, properNames, properCase };
})();
