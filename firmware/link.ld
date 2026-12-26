/* STM32F205RF: 768 KB flash, 128 KB RAM */
MEMORY { FLASH (rx) : ORIGIN = 0x08000000, LENGTH = 768K  RAM (rwx) : ORIGIN = 0x20000000, LENGTH = 128K }
ENTRY(reset)
_stack = ORIGIN(RAM) + LENGTH(RAM);
SECTIONS {
  .text : { KEEP(*(.vectors)) *(.text*) *(.rodata*) . = ALIGN(4); } > FLASH
  .ARM.exidx : { *(.ARM.exidx*) } > FLASH
  .data : { . = ALIGN(4); _data = .; *(.data*) . = ALIGN(4); _data_end = .; } > RAM AT > FLASH
  _data_from = LOADADDR(.data);
  .bss (NOLOAD) : { . = ALIGN(4); _bss = .; *(.bss*) *(COMMON) . = ALIGN(4); _bss_end = .; } > RAM
}
