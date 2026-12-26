/** The list of countries alone: the menu "Location and language" needs it, and nothing else about them. */
import { EU_COUNTRIES } from '@rediacc/shared/subscription/eu-vat';

/** The regions of the list in their order, with their countries. Places without people of their own are left out. */
export const REGION_COUNTRIES = {
  eu: EU_COUNTRIES,
  europe: 'AD AL AX BA BY CH FO GB GG GI IM IS JE LI MC MD ME MK NO RS RU SJ SM UA VA XK'.split(
    ' '
  ),
  northAmerica: 'BM CA GL PM US'.split(' '),
  latinAmerica:
    'AG AI AR AW BB BL BO BQ BR BS BZ CL CO CR CU CW DM DO EC FK GD GF GP GT GY HN HT JM KN KY LC MF MQ MS MX NI PA PE PR PY SR SV SX TC TT UY VC VE VG VI'.split(
      ' '
    ),
  asia: 'AE AF AM AZ BD BH BN BT CN GE HK ID IL IN IO IQ IR JO JP KG KH KP KR KW KZ LA LB LK MM MN MO MV MY NP OM PH PK PS QA SA SG SY TH TJ TL TM TR TW UZ VN YE'.split(
    ' '
  ),
  africa:
    'AO BF BI BJ BW CD CF CG CI CM CV DJ DZ EA EG EH ER ET GA GH GM GN GQ GW IC KE KM LR LS LY MA MG ML MR MU MW MZ NA NE NG RE RW SC SD SH SL SN SO SS ST SZ TD TG TN TZ UG YT ZA ZM ZW'.split(
      ' '
    ),
  oceania: 'AS AU CC CK CX FJ FM GU KI MH MP NC NF NR NU NZ PF PG PN PW SB TK TO TV VU WF WS'.split(
    ' '
  ),
} as const satisfies Record<string, readonly string[]>;
export type RegionId = keyof typeof REGION_COUNTRIES;
