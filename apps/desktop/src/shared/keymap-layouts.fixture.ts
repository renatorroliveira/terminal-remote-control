/**
 * What the keys of some keyboard layouts type by themselves and with Shift, in the order of {@link LAYOUT_CODES}, as
 * XKB's data has them; ␀ for a dead key.
 */
export const LAYOUTS: Readonly<Record<string, readonly [string, string]>> = {
    US: [
        "` 1 2 3 4 5 6 7 8 9 0 - = q w e r t y u i o p [ ] \\ a s d f g h j k l ; ' z x c v b n m , . /",
        '~ ! @ # $ % ^ & * ( ) _ + Q W E R T Y U I O P { } | A S D F G H J K L : " Z X C V B N M < > ?',
    ],
    Dvorak: [
        "` 1 2 3 4 5 6 7 8 9 0 [ ] ' , . p y f g c r l / = \\ a o e u i d h t n s - ; q j k x b m w v z",
        '~ ! @ # $ % ^ & * ( ) { } " < > P Y F G C R L ? + | A O E U I D H T N S _ : Q J K X B M W V Z',
    ],
    'French AZERTY': [
        '² & é " \' ( - è _ ç à ) = a z e r t y u i o p ␀ $ * q s d f g h j k l m ù w x c v b n , ; : !',
        '~ 1 2 3 4 5 6 7 8 9 0 ° + A Z E R T Y U I O P ␀ £ µ Q S D F G H J K L M % W X C V B N ? . / §',
    ],
    Belgian: [
        '² & é " \' ( § è ! ç à ) - a z e r t y u i o p ␀ $ µ q s d f g h j k l m ù w x c v b n , ; : =',
        '³ 1 2 3 4 5 6 7 8 9 0 ° _ A Z E R T Y U I O P ␀ * £ Q S D F G H J K L M % W X C V B N ? . / +',
    ],
    German: [
        '␀ 1 2 3 4 5 6 7 8 9 0 ß ␀ q w e r t z u i o p ü + # a s d f g h j k l ö ä y x c v b n m , . -',
        '° ! " § $ % & / ( ) = ? ␀ Q W E R T Z U I O P Ü * \' A S D F G H J K L Ö Ä Y X C V B N M ; : _',
    ],
    Spanish: [
        "º 1 2 3 4 5 6 7 8 9 0 ' ¡ q w e r t y u i o p ␀ + ç a s d f g h j k l ñ ␀ z x c v b n m , . -",
        'ª ! " · $ % & / ( ) = ? ¿ Q W E R T Y U I O P ␀ * Ç A S D F G H J K L Ñ ␀ Z X C V B N M ; : _',
    ],
    Italian: [
        "\\ 1 2 3 4 5 6 7 8 9 0 ' ì q w e r t y u i o p è + ù a s d f g h j k l ò à z x c v b n m , . -",
        '| ! " £ $ % & / ( ) = ? ^ Q W E R T Y U I O P é * § A S D F G H J K L ç ° Z X C V B N M ; : _',
    ],
    Brazilian: [
        "' 1 2 3 4 5 6 7 8 9 0 - = q w e r t y u i o p ␀ [ ] a s d f g h j k l ç ␀ z x c v b n m , . ;",
        '" ! @ # $ % ␀ & * ( ) _ + Q W E R T Y U I O P ␀ { } A S D F G H J K L Ç ␀ Z X C V B N M < > :',
    ],
    Norwegian: [
        "| 1 2 3 4 5 6 7 8 9 0 + \\ q w e r t y u i o p å ␀ ' a s d f g h j k l ø æ z x c v b n m , . -",
        '§ ! " # ¤ % & / ( ) = ? ␀ Q W E R T Y U I O P Å ␀ * A S D F G H J K L Ø Æ Z X C V B N M ; : _',
    ],
    Icelandic: [
        "␀ 1 2 3 4 5 6 7 8 9 0 ö - q w e r t y u i o p ð ' + a s d f g h j k l æ ␀ z x c v b n m , . þ",
        '␀ ! " # $ % & / ( ) = Ö _ Q W E R T Y U I O P Ð ? * A S D F G H J K L Æ ␀ Z X C V B N M ; : Þ',
    ],
    Turkish: [
        '" 1 2 3 4 5 6 7 8 9 0 * - q w e r t y u ı o p ğ ü , a s d f g h j k l ş i z x c v b n m ö ç .',
        "é ! ' ^ + % & / ( ) = ? _ Q W E R T Y U I O P Ğ Ü ; A S D F G H J K L Ş İ Z X C V B N M Ö Ç :",
    ],
    Czech: [
        '; + ě š č ř ž ý á í é = ␀ q w e r t z u i o p ú ) ␀ a s d f g h j k l ů § y x c v b n m , . -',
        '␀ 1 2 3 4 5 6 7 8 9 0 % ␀ Q W E R T Z U I O P / ( \' A S D F G H J K L " ! Y X C V B N M ? : _',
    ],
    Hungarian: [
        '0 1 2 3 4 5 6 7 8 9 ö ü ó q w e r t z u i o p ő ú ű a s d f g h j k l é á y x c v b n m , . -',
        '§ \' " + ! % / = ( ) Ö Ü Ó Q W E R T Z U I O P Ő Ú Ű A S D F G H J K L É Á Y X C V B N M ? : _',
    ],
    Lithuanian: [
        "` ą č ę ė į š ų ū „ “ - ž q w e r t y u i o p [ ] \\ a s d f g h j k l ; ' z x c v b n m , . /",
        '~ Ą Č Ę Ė Į Š Ų Ū ( ) _ Ž Q W E R T Y U I O P { } | A S D F G H J K L : " Z X C V B N M < > ?',
    ],
    Russian: [
        'ё 1 2 3 4 5 6 7 8 9 0 - = й ц у к е н г ш щ з х ъ \\ ф ы в а п р о л д ж э я ч с м и т ь б ю .',
        'Ё ! " № ; % : ? * ( ) _ + Й Ц У К Е Н Г Ш Щ З Х Ъ / Ф Ы В А П Р О Л Д Ж Э Я Ч С М И Т Ь Б Ю ,',
    ],
    Bulgarian: [
        '( 1 2 3 4 5 6 7 8 9 0 - . , у е и ш щ к с д з ц ; „ ь я а о ж г т н в м ч ю й ъ э ф х п р л б',
        ') ! ? + " % = : / – № $ € ы У Е И Ш Щ К С Д З Ц § “ ѝ Я А О Ж Г Т Н В М Ч Ю Й Ъ Э Ф Х П Р Л Б',
    ],
    Greek: [
        "` 1 2 3 4 5 6 7 8 9 0 - = ; ς ε ρ τ υ θ ι ο π [ ] \\ α σ δ φ γ η ξ κ λ ␀ ' ζ χ ψ ω β ν μ , . /",
        '~ ! @ # $ % ^ & * ( ) _ + : Σ Ε Ρ Τ Υ Θ Ι Ο Π { } | Α Σ Δ Φ Γ Η Ξ Κ Λ ␀ " Ζ Χ Ψ Ω Β Ν Μ < > ?',
    ],
    Hebrew: [
        "; 1 2 3 4 5 6 7 8 9 0 - = / ' ק ר א ט ו ן ם פ ] [ \\ ש ד ג כ ע י ח ל ך ף , ז ס ב ה נ מ צ ת ץ .",
        '~ ! @ # $ % ^ & * ) ( _ + Q W E R T Y U I O P } { | A S D F G H J K L : " Z X C V B N M > < ?',
    ],
    Arabic: [
        'ذ 1 2 3 4 5 6 7 8 9 0 - = ض ص ث ق ف غ ع ه خ ح ج د \\ ش س ي ب ل ا ت ن م ك ط ئ ء ؤ ر ﻻ ى ة و ز ظ',
        'ّ ! @ # $ % ^ & * ) ( _ + َ ً ُ ٌ ﻹ إ ` ÷ × ؛ < > | ِ ٍ ] [ ﻷ أ ـ ، / : " ~ ْ } { ﻵ آ \' , . ؟',
    ],
    Persian: [
        '‍ ۱ ۲ ۳ ۴ ۵ ۶ ۷ ۸ ۹ ۰ - = ض ص ث ق ف غ ع ه خ ح ج چ \\ ش س ی ب ل ا ت ن م ک گ ظ ط ز ر ذ د پ و . /',
        '÷ ! ٬ ٫ ﷼ ٪ × ، * ) ( ـ + ْ ٌ ٍ ً ُ ِ َ ّ ] [ } { | ؤ ئ ي إ أ آ ة » « : ؛ ك ٓ ژ ٰ ‌ ٔ ء > < ؟',
    ],
    Hindi: [
        'ॊ १ २ ३ ४ ५ ६ ७ ८ ९ ० - ृ ौ ै ा ी ू ब ह ग द ज ड ़ ॉ ो े ् ि ु प र क त च ट ॆ ं म न व ल स , . य',
        'ऒ ऍ ॅ # $ % ^ & * ( ) ः ऋ औ ऐ आ ई ऊ भ ङ घ ध झ ढ ञ ऑ ओ ए अ इ उ फ ऱ ख थ छ ठ ऎ ँ ण ऩ ऴ ळ श ष । य़',
    ],
    Thai: [
        '_ ๅ / - ภ ถ ุ ึ ค ต จ ข ช ๆ ไ ำ พ ะ ั ี ร น ย บ ล ฃ ฟ ห ก ด เ ้ ่ า ส ว ง ผ ป แ อ ิ ื ท ม ใ ฝ',
        '% + ๑ ๒ ๓ ๔ ู ฿ ๕ ๖ ๗ ๘ ๙ ๐ " ฎ ฑ ธ ํ ๊ ณ ฯ ญ ฐ , ฅ ฤ ฆ ฏ โ ฌ ็ ๋ ษ ศ ซ . ( ) ฉ ฮ ฺ ์ ? ฒ ฬ ฦ',
    ],
    Korean: [
        "` 1 2 3 4 5 6 7 8 9 0 - = q w e r t y u i o p [ ] \\ a s d f g h j k l ; ' z x c v b n m , . /",
        '~ ! @ # $ % ^ & * ( ) _ + Q W E R T Y U I O P { } | A S D F G H J K L : " Z X C V B N M < > ?',
    ],
};

/** The keys that type characters, by the place each has on a US keyboard. */
export const LAYOUT_CODES: readonly string[] =
    'Backquote Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0 Minus Equal KeyQ KeyW KeyE KeyR KeyT KeyY KeyU KeyI KeyO KeyP BracketLeft BracketRight Backslash KeyA KeyS KeyD KeyF KeyG KeyH KeyJ KeyK KeyL Semicolon Quote KeyZ KeyX KeyC KeyV KeyB KeyN KeyM Comma Period Slash'.split(
        ' ',
    );
