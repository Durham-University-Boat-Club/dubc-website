// The article editor's settings, shared with the tests so we know existing posts survive being opened and saved.
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import { Markdown } from '@tiptap/markdown';

export const extensions = (photoUrl = (s) => s) => [
  StarterKit.configure({ underline: false, link: { openOnClick: false, protocols: ['mailto'] } }),
  // Photos are saved as "/images/..."; show them from wherever they currently are.
  Image.extend({ renderHTML({ HTMLAttributes }) { return ['img', { ...HTMLAttributes, src: photoUrl(HTMLAttributes.src) }]; } }),
  Markdown,
];
