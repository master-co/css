const wide = /[\u1100-\u11ff\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\uff00-\uff60]/

/** The room a search result gives a title and a description. */
export const resultWidth = { title: 60, description: 160 }

/** Combining marks take no room of their own; a full-width character takes that of two Latin ones. */
export const widthOf = (text: string) => [...text.replace(/\p{Mn}/gu, '')].reduce((sum, character) => sum + (wide.test(character) ? 2 : 1), 0)
