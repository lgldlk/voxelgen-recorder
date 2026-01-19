import React from 'react';

const DotLoading: React.FC = () => {
  return (
    <div className='flex items-center gap-1'>
      {[0, 1, 2, 3, 4].map((i) => (
        <div
          key={i}
          className='w-2 h-2 bg-(--fg-primary) rounded-sm animate-wave'
          style={{
            animationDelay: `${i * 100}ms`,
          }}
        />
      ))}
      <span className='sr-only'>Loading...</span>
    </div>
  );
};

export default DotLoading;
