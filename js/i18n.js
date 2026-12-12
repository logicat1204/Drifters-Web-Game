import {english,englishPatterns} from './languages/en.mjs';

const storageKey='touge-language';
let selected;
try{selected=localStorage.getItem(storageKey);}catch{}
export const language=()=>selected==='en'?'en':'es';
export const hasLanguage=()=>['es','en'].includes(selected);
export function chooseLanguage(value){
  selected=value==='en'?'en':'es';
  try{localStorage.setItem(storageKey,selected);}catch{}
}

export function t(text){
  if(language()!=='en'||typeof text!=='string'||!/[A-Za-zÀ-ÿ]/.test(text))return text;
  const input=text.trim().replace(/\s+/g,' '),translated=english.get(input.toLowerCase());
  if(translated!==undefined){
    const upper=input===input.toUpperCase();
    const lower=input===input.toLowerCase();
    return text.replace(input===text.trim()?input:text.trim(),upper?translated.toUpperCase():lower?translated.toLowerCase():translated);
  }
  for(const [pattern,value] of englishPatterns){if(pattern.test(input))return text.replace(text.trim(),input.replace(pattern,value));}
  return text;
}

const attributes=['aria-label','title','placeholder','alt','data-description'];
const ignored='[translate="no"], style, script, code, #menu-driver-name, #profile-name, #online-driver-name';
function nodeText(node){
  if(!node.parentElement||node.parentElement.closest(ignored))return;
  const translated=t(node.data);
  if(translated!==node.data)node.data=translated;
}
function nodeAttributes(node){
  if(node.closest(ignored))return;
  for(const name of attributes){
    if(!node.hasAttribute(name))continue;
    const value=node.getAttribute(name),translated=t(value);
    if(translated!==value)node.setAttribute(name,translated);
  }
}
function tree(node){
  if(node.nodeType===Node.TEXT_NODE){nodeText(node);return;}
  if(node.nodeType!==Node.ELEMENT_NODE||node.closest(ignored))return;
  nodeAttributes(node);
  const walker=document.createTreeWalker(node,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT);
  for(let child;child=walker.nextNode();){
    if(child.nodeType===Node.TEXT_NODE)nodeText(child);
    else nodeAttributes(child);
  }
}
export function localize(){
  document.documentElement.lang=language();
  if(language()!=='en')return;
  tree(document.body);
  const observer=new MutationObserver(changes=>{
    for(const change of changes){
      if(change.type==='characterData')nodeText(change.target);
      else if(change.type==='attributes')nodeAttributes(change.target);
      else for(const node of change.addedNodes)tree(node);
    }
  });
  observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:attributes});
}
