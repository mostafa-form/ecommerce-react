/* eslint-disable no-alert */
import { useState } from 'react';
import { v4 as uuidv4 } from 'uuid';

const useFileHandler = (initState) => {
  const [imageFile, setImageFile] = useState(initState);
  const [isFileLoading, setFileLoading] = useState(false);

  const removeImage = ({ id, name }) => {
    const items = imageFile[name].filter((item) => item.id !== id);

    setImageFile({
      ...imageFile,
      [name]: items
    });
  };

  const onFileChange = (event, { name, type }) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;
    const img = files[0];
    const size = img.size / 1024 / 1024;
    const allowedTypes = ['image/jpeg', 'image/png'];
    const fileName = img.name || '';

    setFileLoading(true);
    // Validate by MIME type first, fall back to extension check on filename
    if (!allowedTypes.includes(img.type) && !/\.(jpe?g|png)$/i.test(fileName)) {
      alert('File type must be JPEG or PNG');
      setFileLoading(false);
    } else if (size > 0.5) {
      alert('File size exceeded 500kb, consider optimizing your image');
      setFileLoading(false);
    } else if (type === 'multiple') {
      const filesArr = Array.from(files);
      // Validate all files before reading
      for (let i = 0; i < filesArr.length; i += 1) {
        const f = filesArr[i];
        const fSize = f.size / 1024 / 1024;
        const fName = f.name || '';
        if (!allowedTypes.includes(f.type) && !/\.(jpe?g|png)$/i.test(fName)) {
          alert('All files must be JPEG or PNG');
          setFileLoading(false);
          return;
        }
        if (fSize > 0.5) {
          alert('One or more files exceed 500kb, consider optimizing your images');
          setFileLoading(false);
          return;
        }
      }

      let loaded = 0;
      filesArr.forEach((file) => {
        const reader = new FileReader();
        reader.addEventListener('load', (e) => {
          setImageFile((oldFiles) => ({
            ...oldFiles,
            [name]: [...oldFiles[name], { file, url: e.target.result, id: uuidv4() }]
          }));
          loaded += 1;
          if (loaded === filesArr.length) {
            setFileLoading(false);
          }
        });
        reader.addEventListener('error', () => {
          // Ensure loading state is cleared on read error
          setFileLoading(false);
        });
        reader.readAsDataURL(file);
      });
    } else { // type is single
      const reader = new FileReader();

      reader.addEventListener('load', (e) => {
        setImageFile({
          ...imageFile,
          [name]: { file: img, url: e.target.result }
        });
        setFileLoading(false);
      });
      reader.addEventListener('error', () => {
        setFileLoading(false);
      });
      reader.readAsDataURL(img);
    }
  };

  return {
    imageFile,
    setImageFile,
    isFileLoading,
    onFileChange,
    removeImage
  };
};

export default useFileHandler;
