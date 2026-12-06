import {N5} from './grammar-n5';
import {N4} from './grammar-n4';
import {N4_EXTRA} from './grammar-n5n4-extra';
import {N3A} from './grammar-n3a';
import {N3B} from './grammar-n3b';
import {N2A} from './grammar-n2a';
import {N2B} from './grammar-n2b';
import {N1A} from './grammar-n1a';
import {N1B} from './grammar-n1b';

export const GRAMMAR=[...N5,...N4,...N4_EXTRA,...N3A,...N3B,...N2A,...N2B,...N1A,...N1B];
export const GRAMMAR_BY_ID=new Map(GRAMMAR.map(point=>[point.id,point]));
