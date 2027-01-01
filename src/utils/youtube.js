/** YouTube 網址裡的影片代號，認不出來就回 null */
export const getYouTubeId = (url) => {
    const match = url?.match(/^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/);
    return match && match[2].length === 11 ? match[2] : null;
};
